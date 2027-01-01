/**
 * Der Rahmen eines proaktiven Friend-Laufs: einmal am Tag nachsehen, ob es einen
 * konkreten Anlass gibt, der Person zu schreiben — und sonst schweigen.
 * Was ein Friend dafür liest und schreibt, steht in seinem `compose`
 * (`friendRuntimes.ts`); hier stehen Profil, Einwilligung, Thread, Claim,
 * Abschluss, Benachrichtigung, Push, Mail und Pause.
 *
 * Gelernt aus ChatGPT dots (#6246): ein Fund muss neu, aktuell und konkret
 * nützlich sein; Schweigen ist der Normalfall.
 *
 * Neben der einen Nachricht des Tages kann ein Lauf Hinweise schreiben, je
 * einen zu einem Fund (Ledger `friend_hints`). Sie bleiben im Chat stehen, auch
 * wenn das nächste Briefing das alte ersetzt.
 *
 * Gelernt aus Rakazo und OpenMausBot (beide Apache-2.0, nur die Ideen):
 * - Ein Fehlschlag wartet 15 min · 2^(n-1), höchstens 4 h; nach
 *   `MAX_ATTEMPTS` Fehlschlägen an einem Tag schaltet sich der Friend ab
 *   (`friend_prefs`, Grund `failures`) und sagt das der Person einmal.
 *
 * Abschalten darf nur ein Fehlschlag, der an dieser Person hängt. Ist die
 * Post-Sammlung nicht lesbar, fehlt der Auftrag oder antwortet kein Anbieter
 * (`SharedOutage`), trifft das alle zugleich: der Lauf scheitert und wartet wie
 * jeder andere, aber er pausiert niemanden, und der Worker bricht seinen Takt ab.
 */
import { randomUUID } from 'node:crypto';

import { type FriendHintKind, type FriendId } from '@gruenerator/contracts';
import { buildChatThreadSlug } from '@gruenerator/shared/utils';

import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { createLogger } from '../../utils/logger.js';
import { berlinDay } from '../briefing/time.js';
import { acquireThreadRun } from '../chat/threadRunLock.js';
import { createNotification } from '../notifications/NotificationService.js';

import {
  claim,
  deferRun,
  finish,
  FINISH_SQL,
  finishParams,
  MAX_ATTEMPTS,
  pauseAfterFailures,
  REASON_MAX,
  SharedOutage,
  type FriendRunResult,
} from './friendLedger.js';
import { mailFriendMessage } from './friendMail.js';
import { getFriendPrefs } from './friendPrefs.js';
import { loadFriendProfile } from './friendProfile.js';
import { FRIEND_RUNTIMES } from './friendRuntimes.js';
import {
  ensureFriendThread,
  findFriendThread,
  FRIEND_PROACTIVE_INTENT,
  type FriendThread,
} from './friendThread.js';

import type { FriendPost, FriendSilent, FriendSilentHints } from './friendRun.types.js';
import type { PoolClient } from 'pg';

const log = createLogger('friends:proactive');

// ── Lauf ────────────────────────────────────────────────────────────────────

/**
 * Die früheren Nachrichten des Friends wegräumen, die die Person weder
 * beantwortet noch bewertet hat, samt ihren Glocken. Nur in diesem Thread; die
 * Ledger-Zeilen bleiben (`message_id` wird per FK leer). `rated` steht an der
 * Nachricht, weil ein erzwungener Lauf seine Ledger-Zeile samt Bewertung löscht.
 */
async function removeUnanswered(
  client: PoolClient,
  userId: string,
  threadId: string,
  keepId: string
): Promise<void> {
  const removed = await client.query<{ id: string }>(
    `DELETE FROM chat_messages m
     WHERE m.thread_id = $1 AND m.id <> $2 AND m.tool_results->>'intent' = 'friend_proactive'
       AND m.created_at > COALESCE((SELECT max(u.created_at) FROM chat_messages u
                                     WHERE u.thread_id = $1 AND u.role = 'user'), '-infinity')
       AND m.tool_results->>'rated' IS NULL
       AND m.tool_results->'hint' IS NULL
     RETURNING m.id::text AS id`,
    [threadId, keepId]
  );
  if (removed.rows.length === 0) return;
  await client.query(
    `DELETE FROM notifications WHERE user_id = $1 AND metadata->>'messageId' = ANY($2::text[])`,
    [userId, removed.rows.map((r) => r.id)]
  );
}

type Query = (sql: string, params: unknown[]) => Promise<unknown>;

/** Ein Fund, der dran war: geschrieben (`messageId`) oder verschwiegen (`reason`). */
const recordHint = (
  query: Query,
  run: { userId: string; friendId: FriendId; day: string },
  hint: { key: string; kind: FriendHintKind; reason: string | null; messageId: string | null }
) =>
  query(
    `INSERT INTO friend_hints (user_id, friend_id, key, kind, day, outcome, reason, message_id, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, clock_timestamp())`,
    [
      run.userId,
      run.friendId,
      hint.key,
      hint.kind,
      run.day,
      hint.messageId ? 'posted' : 'silent',
      hint.reason?.slice(0, REASON_MAX) ?? null,
      hint.messageId,
    ]
  );

/** Ein Lauf, der etwas in den Chat schreibt: Briefing, Hinweise oder beides. */
export type WritingRun = FriendPost | (FriendSilent & { hints: FriendSilentHints });

/**
 * Nachrichten anhängen — nur wenn seit dem Lesen niemand im Thread geschrieben
 * hat. Die Ledger entstehen in derselben Transaktion: stünde eine Nachricht
 * ohne sie im Thread, gälte der Lauf als gescheitert, und der nächste Versuch
 * schriebe dieselben Posts ein zweites Mal (#6379).
 */
export async function appendMessage({
  thread,
  userId,
  friendId,
  day,
  outcome,
}: {
  thread: FriendThread;
  userId: string;
  friendId: FriendId;
  day: string;
  outcome: WritingRun;
}): Promise<{ briefingId: string | null; hintIds: string[] } | null> {
  const { threadId } = thread;
  const guard = outcome.outcome === 'posted' ? outcome : outcome.hints;
  // Eigener Halter: ein laufender Turn der Person (anderer Halter) gewinnt, der
  // Lauf schreibt dann nicht dazwischen.
  const lease = await acquireThreadRun(threadId, `friend:${friendId}`, randomUUID());
  if (!lease) return null;
  try {
    const db = getPostgresInstance();
    return await db.transaction(async (client) => {
      const last = await client.query(
        `SELECT id FROM chat_messages WHERE thread_id = $1 AND content IS NOT NULL
         ORDER BY created_at DESC LIMIT 1`,
        [threadId]
      );
      const lastId = (last.rows[0] as { id: string } | undefined)?.id ?? null;
      if (lastId !== guard.expectedLast) return null;
      // Vor der Nachricht: ab ihr trägt der Chat private Inhalte (privateTurn.ts).
      if (guard.privateContent) {
        await client.query(`UPDATE chat_threads SET holds_private_content = TRUE WHERE id = $1`, [
          threadId,
        ]);
      }
      // `clock_timestamp`: `now()` stünde für alle Nachrichten der Transaktion
      // gleich, und ihre Reihenfolge im Chat wäre zufällig.
      const insert = async (content: string, toolResults: Record<string, unknown>) => {
        const inserted = await client.query(
          `INSERT INTO chat_messages (thread_id, role, content, tool_results, user_id, created_at)
           VALUES ($1, 'assistant', $2, $3, NULL, clock_timestamp()) RETURNING id`,
          [
            threadId,
            content,
            JSON.stringify({ intent: FRIEND_PROACTIVE_INTENT, friendId, ...toolResults }),
          ]
        );
        return (inserted.rows[0] as { id: string }).id;
      };
      const briefingId =
        outcome.outcome === 'posted'
          ? await insert(outcome.content, { refs: outcome.refs, ...outcome.toolResults })
          : null;
      await client.query(
        `UPDATE chat_threads SET updated_at = NOW() WHERE id = $1 AND user_id = $2`,
        [threadId, userId]
      );
      if (briefingId && FRIEND_RUNTIMES[friendId].rhythm === 'daily') {
        await removeUnanswered(client, userId, threadId, briefingId);
      }
      const record = (hint: Parameters<typeof recordHint>[2]) =>
        recordHint((sql, params) => client.query(sql, params), { userId, friendId, day }, hint);
      const hintIds: string[] = [];
      for (const { key, kind, content } of outcome.hints?.posts ?? []) {
        const messageId = await insert(content, { refs: [], hint: { key, kind } });
        await record({ key, kind, reason: null, messageId });
        hintIds.push(messageId);
      }
      for (const silent of outcome.hints?.silent ?? []) {
        await record({ ...silent, messageId: null });
      }
      await client.query(
        FINISH_SQL,
        finishParams(userId, friendId, day, outcome.outcome, outcome.reason, {
          refs: outcome.refs ?? [],
          seen: outcome.seen ?? [],
          threadId,
          ...(outcome.outcome === 'posted' && { messageId: briefingId, ...outcome.traits }),
        })
      );
      if (outcome.outcome === 'posted') await outcome.onInsert?.(client);
      return { briefingId, hintIds };
    });
  } finally {
    await lease.release();
  }
}

/**
 * Ein Lauf für eine Person und einen Friend. Wirft nicht: ein Fehler landet als
 * `failed` im Ledger und ist nach seiner Wartezeit neu versuchbar (`failedRunDue`).
 * `deferred`: ein Turn läuft gerade, der Lauf wartet; `null`: kein Lauf.
 */
export async function runFriendProactive(
  userId: string,
  friendId: FriendId,
  opts: { now?: Date; force?: boolean } = {}
): Promise<FriendRunResult | 'deferred' | null> {
  const now = opts.now ?? new Date();
  const day = berlinDay(now);

  const profile = await loadFriendProfile(userId);
  if (!profile || !profile.hasConsent) return null;
  const daily = FRIEND_RUNTIMES[friendId].rhythm === 'daily';
  const existing = await findFriendThread(userId, friendId);
  // Ein Briefing bringt seinen Chat selbst mit, sofern es eingeschaltet ist.
  if (!existing && !(daily && (await getFriendPrefs(userId, friendId)).proactive)) return null;
  const attempt = await claim(userId, friendId, day, opts.force === true);
  if (attempt === null) return null;
  let thread = existing;

  const fail = async (reason: string, shared = false): Promise<FriendRunResult> => {
    const result = await finish(userId, friendId, day, 'failed', reason);
    // Ohne Chat gäbe es niemanden, dem man die Pause sagen könnte.
    if (!shared && attempt >= MAX_ATTEMPTS && thread) {
      await pauseAfterFailures(userId, friendId, thread, reason);
    }
    return { ...result, shared };
  };

  try {
    // Erst nach dem Claim: sonst legte jeder weitere Aufruf am selben Tag einen
    // gelöschten Chat wieder an.
    thread ??= await ensureFriendThread(userId, friendId);
    const outcome = await FRIEND_RUNTIMES[friendId].compose({
      userId,
      friendId,
      day,
      now,
      profile,
      thread,
    });
    if (outcome.outcome === 'failed') return await fail(outcome.reason, outcome.shared === true);
    // Was in den Chat geht; ein stiller Tag ohne Hinweise schreibt nichts.
    const writing: WritingRun | null =
      outcome.outcome === 'posted'
        ? outcome
        : outcome.hints?.posts.length
          ? { ...outcome, hints: outcome.hints }
          : null;
    if (!writing) {
      const db = getPostgresInstance();
      for (const silent of outcome.hints?.silent ?? []) {
        await recordHint(
          (sql, params) => db.query(sql, params),
          { userId, friendId, day },
          { ...silent, messageId: null }
        );
      }
      return await finish(userId, friendId, day, 'silent', outcome.reason, {
        refs: outcome.refs ?? [],
        seen: outcome.seen ?? [],
      });
    }

    const written = await appendMessage({ thread, userId, friendId, day, outcome: writing });
    if (!written) {
      // Das Briefing soll nicht ausfallen, weil die Person gerade schreibt.
      if (daily) {
        await deferRun(userId, friendId, day);
        return 'deferred';
      }
      // `seen` bleibt leer: die Posts hat die Person nie zu sehen bekommen.
      return await finish(
        userId,
        friendId,
        day,
        'silent',
        'Die Person schrieb gerade im Thread — nicht dazwischen gefunkt.',
        { refs: writing.refs ?? [] }
      );
    }

    const { threadId } = thread;
    const actionUrl = `/chat/${buildChatThreadSlug(thread.threadTitle, thread.slugSuffix)}`;
    const notify = async (
      notice: { type: FriendPost['notice']['type']; title: string; body: string; push: boolean },
      messageId: string | null
    ) =>
      createNotification({
        userId,
        type: notice.type,
        title: notice.title,
        body: notice.body,
        actionUrl,
        groupKey: `friend-${friendId}-${day}`,
        // Über `messageId` geht die Glocke mit, wenn die Nachricht ersetzt wird.
        metadata: {
          threadId,
          friendId,
          day,
          ...(daily && messageId && { messageId }),
        },
        // Nur abschalten: `push: true` überginge die Einstellung der Person.
        ...(!notice.push && { channelOverride: { push: false } }),
      }).catch((error: unknown) => {
        log.warn(`friend notification failed user=${userId}: ${(error as Error).message}`);
      });

    if (writing.outcome === 'posted') {
      const { notice } = writing;
      if (notice.mail) await mailFriendMessage({ userId, ...notice.mail, actionUrl });
      await notify(notice, written.briefingId);
    } else if (writing.hints.notice) {
      await notify({ type: 'friend_message', ...writing.hints.notice }, null);
    }

    log.info(
      `friend message posted user=${userId} friend=${friendId} refCount=${writing.refs?.length ?? 0} hints=${written.hintIds.length}`
    );
    return {
      outcome: writing.outcome,
      reason: writing.reason,
      shared: false,
      ...(writing.outcome === 'silent' && { hinted: true }),
    };
  } catch (error) {
    log.error(`friend run failed user=${userId} friend=${friendId}: ${(error as Error).message}`);
    return await fail((error as Error).message, error instanceof SharedOutage).catch(() => null);
  }
}
