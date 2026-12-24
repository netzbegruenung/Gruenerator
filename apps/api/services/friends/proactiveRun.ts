/**
 * Der Rahmen eines proaktiven Friend-Laufs: einmal am Tag nachsehen, ob es einen
 * konkreten Anlass gibt, der Person zu schreiben — und sonst schweigen.
 * Was ein Friend dafür liest und schreibt, steht in seinem `compose`
 * (`friendRuntimes.ts`); hier stehen Profil, Einwilligung, Thread, Claim,
 * Abschluss, Benachrichtigung, Mail und Pause.
 *
 * Gelernt aus ChatGPT dots (#6246): ein Fund muss neu, aktuell und konkret
 * nützlich sein; Schweigen ist der Normalfall.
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

import { type FriendId } from '@gruenerator/contracts';
import { buildChatThreadSlug } from '@gruenerator/shared/utils';

import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { createLogger } from '../../utils/logger.js';
import { berlinDay } from '../briefing/time.js';
import { acquireThreadRun } from '../chat/threadRunLock.js';
import { numberMemories, renderMemoryLines } from '../memory/memoryPrompt.js';
import { loadTurnMemories } from '../memory/memoryRetrieval.js';
import { createNotification } from '../notifications/NotificationService.js';

import {
  claim,
  finish,
  FINISH_SQL,
  finishParams,
  MAX_ATTEMPTS,
  pauseAfterFailures,
  SharedOutage,
  type FriendRunResult,
} from './friendLedger.js';
import { mailFriendMessage } from './friendMail.js';
import { loadFriendProfile } from './friendProfile.js';
import { FRIEND_RUNTIMES } from './friendRuntimes.js';
import { FRIEND_PROACTIVE_INTENT, findFriendThread, type FriendThread } from './friendThread.js';

import type { FriendPost } from './friendRun.types.js';
import type { Inputs } from './social/composeSocial.js';

const log = createLogger('friends:proactive');

const THREAD_TAIL = 8;
const THREAD_MESSAGE_MAX = 600;

// ── Eingaben ────────────────────────────────────────────────────────────────

export async function loadThreadTail(threadId: string): Promise<{
  tail: Inputs['threadTail'];
  lastMessageId: string | null;
}> {
  const rows = (await getPostgresInstance().query(
    `SELECT m.id, m.role, m.content,
            EXISTS (SELECT 1 FROM friend_runs r
                     WHERE r.message_id = m.id AND r.kind = 'eigenes') AS own_content
     FROM chat_messages m
     WHERE m.thread_id = $1 AND m.content IS NOT NULL
     ORDER BY m.created_at DESC LIMIT ${THREAD_TAIL}`,
    [threadId]
  )) as Array<{ id: string; role: string; content: string; own_content: boolean }>;
  return {
    tail: rows.reverse().map((r) => ({
      role: r.role,
      content: r.content.slice(0, THREAD_MESSAGE_MAX),
      ownContent: r.own_content,
    })),
    lastMessageId: rows.length > 0 ? (rows[rows.length - 1]?.id ?? null) : null,
  };
}

export async function loadMemoryLines(
  userId: string,
  topic: string,
  groupId: string | null
): Promise<string> {
  const rows = (await getPostgresInstance().query(
    `SELECT memory_enabled FROM profiles WHERE id = $1`,
    [userId]
  )) as Array<{ memory_enabled: boolean | null }>;
  if (rows[0]?.memory_enabled === false) return '';
  const turn = await loadTurnMemories(userId, topic, { groupId });
  return renderMemoryLines(numberMemories(turn));
}

// ── Lauf ────────────────────────────────────────────────────────────────────

/**
 * Nachricht anhängen — nur wenn seit dem Lesen niemand im Thread geschrieben
 * hat. Der Ledger wird in derselben Transaktion `posted`: stünde die Nachricht
 * ohne ihn im Thread, gälte der Lauf als gescheitert, und der nächste Versuch
 * schriebe dieselben Posts ein zweites Mal (#6379).
 */
export async function appendMessage({
  thread,
  userId,
  friendId,
  day,
  post,
}: {
  thread: FriendThread;
  userId: string;
  friendId: FriendId;
  day: string;
  post: FriendPost;
}): Promise<string | null> {
  const { threadId } = thread;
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
      if (lastId !== post.expectedLast) return null;
      const inserted = await client.query(
        `INSERT INTO chat_messages (thread_id, role, content, tool_results, user_id)
         VALUES ($1, 'assistant', $2, $3, NULL) RETURNING id`,
        [
          threadId,
          post.content,
          JSON.stringify({
            intent: FRIEND_PROACTIVE_INTENT,
            friendId,
            refs: post.refs,
            ...post.toolResults,
          }),
        ]
      );
      await client.query(
        `UPDATE chat_threads SET updated_at = NOW() WHERE id = $1 AND user_id = $2`,
        [threadId, userId]
      );
      const messageId = (inserted.rows[0] as { id: string }).id;
      await client.query(
        FINISH_SQL,
        finishParams(userId, friendId, day, 'posted', post.reason, {
          refs: post.refs,
          seen: post.seen,
          threadId,
          messageId,
          ...post.traits,
        })
      );
      await post.onInsert?.(client);
      return messageId;
    });
  } finally {
    await lease.release();
  }
}

/**
 * Ein Lauf für eine Person und einen Friend. Wirft nicht: ein Fehler landet als
 * `failed` im Ledger und ist nach seiner Wartezeit neu versuchbar (`failedRunDue`).
 */
export async function runFriendProactive(
  userId: string,
  friendId: FriendId,
  opts: { now?: Date; force?: boolean } = {}
): Promise<FriendRunResult | null> {
  const now = opts.now ?? new Date();
  const day = berlinDay(now);

  const profile = await loadFriendProfile(userId);
  if (!profile || !profile.hasConsent) return null;
  const thread = await findFriendThread(userId, friendId);
  if (!thread) return null;
  const attempt = await claim(userId, friendId, day, opts.force === true);
  if (attempt === null) return null;

  const fail = async (reason: string, shared = false): Promise<FriendRunResult> => {
    const result = await finish(userId, friendId, day, 'failed', reason);
    if (!shared && attempt >= MAX_ATTEMPTS) {
      await pauseAfterFailures(userId, friendId, thread, reason);
    }
    return { ...result, shared };
  };

  try {
    const outcome = await FRIEND_RUNTIMES[friendId].compose({
      userId,
      friendId,
      day,
      now,
      profile,
      thread,
    });
    if (outcome.outcome === 'failed') return await fail(outcome.reason, outcome.shared === true);
    if (outcome.outcome === 'silent') {
      return await finish(userId, friendId, day, 'silent', outcome.reason, {
        refs: outcome.refs ?? [],
        seen: outcome.seen ?? [],
      });
    }

    const messageId = await appendMessage({ thread, userId, friendId, day, post: outcome });
    if (!messageId) {
      // `seen` bleibt leer: die Posts hat die Person nie zu sehen bekommen.
      return await finish(
        userId,
        friendId,
        day,
        'silent',
        'Die Person schrieb gerade im Thread — nicht dazwischen gefunkt.',
        { refs: outcome.refs }
      );
    }

    const actionUrl = `/chat/${buildChatThreadSlug(thread.threadTitle, thread.slugSuffix)}`;
    const { notice } = outcome;
    if (notice.mail) await mailFriendMessage({ userId, ...notice.mail, actionUrl });
    await createNotification({
      userId,
      type: notice.type,
      title: notice.title,
      body: notice.body,
      actionUrl,
      groupKey: `friend-${friendId}-${day}`,
      metadata: { threadId: thread.threadId, friendId, day },
    }).catch((error: unknown) => {
      log.warn(`friend notification failed user=${userId}: ${(error as Error).message}`);
    });

    log.info(`friend message posted user=${userId} friend=${friendId} refs=${outcome.refs.length}`);
    return { outcome: 'posted', reason: outcome.reason, shared: false };
  } catch (error) {
    log.error(`friend run failed user=${userId} friend=${friendId}: ${(error as Error).message}`);
    return await fail((error as Error).message, error instanceof SharedOutage).catch(() => null);
  }
}
