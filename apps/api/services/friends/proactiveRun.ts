/**
 * Der proaktive Lauf eines Friends: einmal am Tag nachsehen, ob es einen
 * konkreten Anlass gibt, der Person zu schreiben — und sonst schweigen.
 *
 * Gelernt aus ChatGPT dots (#6246): ein Fund muss neu, aktuell und konkret
 * nützlich sein; Schweigen ist der Normalfall. Anders als dort liest der Lauf
 * nur öffentliche Daten (gescrapte Posts der Grünen) plus den eigenen Thread
 * und das Gedächtnis der Person — keine Konnektoren, keine Mail.
 *
 * Bewusst EIN strukturierter Modellaufruf statt der Werkzeug-Schleife: alles,
 * was der Lauf braucht, liegt vorher fest, und ein Hintergrundlauf kann weder
 * nachfragen noch freigeben lassen. Daten (Konto, Datum, Link) nennt die
 * Nachricht nur über Verweise auf die vorgelegten Posts (`refs`); den Link
 * setzt der Code aus der Nutzlast, nie das Modell.
 *
 * Der Ledger `friend_runs` (PK Person, Friend, Tag) ist der Claim — höchstens
 * ein Lauf und damit höchstens eine Nachricht je Tag, auch über Cluster-Worker.
 * Seine Zeilen sind zugleich die „Aktivität", die der Thread zeigt.
 */
import { randomUUID } from 'node:crypto';

import { type FriendId, type FriendRunResponse } from '@gruenerator/contracts';
import { buildChatThreadSlug } from '@gruenerator/shared/utils';

import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { createLogger } from '../../utils/logger.js';
import { runWithUsageContext } from '../../utils/usageContext.js';
import { aiObject } from '../ai/generate.js';
import { loadBriefingProfile, lvForRoles } from '../briefing/collectInputs.js';
import { berlinDay, shiftDay } from '../briefing/time.js';
import { acquireThreadRun } from '../chat/threadRunLock.js';
import { numberMemories, renderMemoryLines } from '../memory/memoryPrompt.js';
import { loadTurnMemories } from '../memory/memoryRetrieval.js';
import { createNotification } from '../notifications/NotificationService.js';
import { getInternalFriendPrompt } from '../skills/internalPrompts.js';

import { FRIEND_PROACTIVE_INTENT, findFriendThread } from './friendThread.js';
import { FRIENDS_LANE, FRIENDS_MODEL } from './model.js';
import { anniversaryWindow, readSocialPosts, type SocialPost } from './socialPosts.js';

import type { StructuredValidation } from '../ai/structuredParsing.js';

const log = createLogger('friends:proactive');

/** Ab diesem Alter gilt ein `pending`-Claim als liegen geblieben. */
const STALE_CLAIM_INTERVAL = '10 minutes';
const RECENT_LIMIT = 30;
const LV_LIMIT = 10;
const ANNIVERSARY_LIMIT = 10;
const POST_TEXT_MAX = 400;
const THREAD_TAIL = 8;
const THREAD_MESSAGE_MAX = 600;
const MESSAGE_MAX = 900;
const REASON_MAX = 240;
const MAX_REFS = 3;
const TIMEOUT_MS = 30_000;

export interface Decision {
  post: boolean;
  message: string;
  reason: string;
  refs: string[];
}

interface Inputs {
  locale: 'de-DE' | 'de-AT';
  firstName: string | null;
  lvName: string | null;
  recent: SocialPost[];
  anniversary: SocialPost[];
  threadTail: Array<{ role: string; content: string }>;
  memoryLines: string;
}

// ── Ledger ──────────────────────────────────────────────────────────────────

async function claim(
  userId: string,
  friendId: FriendId,
  day: string,
  force: boolean
): Promise<boolean> {
  const db = getPostgresInstance();
  if (force) {
    await db.query(`DELETE FROM friend_runs WHERE user_id = $1 AND friend_id = $2 AND day = $3`, [
      userId,
      friendId,
      day,
    ]);
  }
  const rows = await db.query(
    `INSERT INTO friend_runs (user_id, friend_id, day, outcome) VALUES ($1, $2, $3, 'pending')
     ON CONFLICT (user_id, friend_id, day) DO UPDATE SET outcome = 'pending', updated_at = NOW()
       WHERE friend_runs.outcome IN ('pending', 'failed')
         AND friend_runs.updated_at < NOW() - INTERVAL '${STALE_CLAIM_INTERVAL}'
     RETURNING user_id`,
    [userId, friendId, day]
  );
  return rows.length > 0;
}

async function finish(
  userId: string,
  friendId: FriendId,
  day: string,
  outcome: 'posted' | 'silent' | 'failed',
  reason: string,
  refs: string[] = [],
  threadId: string | null = null
): Promise<FriendRunResponse> {
  await getPostgresInstance().query(
    `UPDATE friend_runs SET outcome = $4, reason = $5, refs = $6, thread_id = COALESCE($7, thread_id), updated_at = NOW()
     WHERE user_id = $1 AND friend_id = $2 AND day = $3`,
    [userId, friendId, day, outcome, reason.slice(0, REASON_MAX), JSON.stringify(refs), threadId]
  );
  return { outcome, reason };
}

async function previousRunDay(
  userId: string,
  friendId: FriendId,
  day: string
): Promise<string | null> {
  const rows = (await getPostgresInstance().query(
    `SELECT day::text AS day FROM friend_runs
     WHERE user_id = $1 AND friend_id = $2 AND day < $3 AND outcome IN ('posted', 'silent')
     ORDER BY day DESC LIMIT 1`,
    [userId, friendId, day]
  )) as Array<{ day: string }>;
  return rows[0]?.day ?? null;
}

// ── Eingaben ────────────────────────────────────────────────────────────────

async function loadThreadTail(threadId: string): Promise<{
  tail: Array<{ role: string; content: string }>;
  lastMessageId: string | null;
}> {
  const rows = (await getPostgresInstance().query(
    `SELECT id, role, content FROM chat_messages
     WHERE thread_id = $1 AND content IS NOT NULL
     ORDER BY created_at DESC LIMIT ${THREAD_TAIL}`,
    [threadId]
  )) as Array<{ id: string; role: string; content: string }>;
  return {
    tail: rows
      .reverse()
      .map((r) => ({ role: r.role, content: r.content.slice(0, THREAD_MESSAGE_MAX) })),
    lastMessageId: rows.length > 0 ? (rows[rows.length - 1]?.id ?? null) : null,
  };
}

async function loadMemoryLines(userId: string): Promise<string> {
  const rows = (await getPostgresInstance().query(
    `SELECT memory_enabled FROM profiles WHERE id = $1`,
    [userId]
  )) as Array<{ memory_enabled: boolean | null }>;
  if (rows[0]?.memory_enabled === false) return '';
  const turn = await loadTurnMemories(userId, 'Social Media Posts', { groupId: null });
  return renderMemoryLines(numberMemories(turn));
}

/** Posts aus beiden Listen ohne Doppel (ein LV-Post steht auch im Länder-Abruf). */
function dedupe(posts: SocialPost[]): SocialPost[] {
  const seen = new Set<string>();
  return posts.filter((p) => (seen.has(p.url) ? false : (seen.add(p.url), true)));
}

// ── Prompt ──────────────────────────────────────────────────────────────────

/** Ein Post als Zeile mit Kennung `[Nn]` bzw. `[Jn]`, über die das Modell verweist. */
function postLine(tag: string, p: SocialPost): string {
  const who = [p.account ? `@${p.account}` : null, p.accountKind, p.landesverband]
    .filter(Boolean)
    .join(', ');
  const text = p.text.replace(/\s+/g, ' ').slice(0, POST_TEXT_MAX);
  return `[${tag}] ${p.publishedAt.slice(0, 10)} · ${p.platform} · ${who}\n${text}`;
}

export function buildPrompt(inputs: Inputs, day: string): string {
  const parts: string[] = [`Heute ist ${day}.`];
  if (inputs.firstName) parts.push(`Die Person heißt ${inputs.firstName}.`);
  if (inputs.locale === 'de-AT') parts.push('Die Person ist in Österreich aktiv.');
  if (inputs.lvName) parts.push(`Ihr Landesverband: ${inputs.lvName}.`);
  parts.push(
    inputs.recent.length > 0
      ? `## Neue Posts seit dem letzten Nachsehen\n${inputs.recent.map((p, i) => postLine(`N${i + 1}`, p)).join('\n\n')}`
      : '## Neue Posts seit dem letzten Nachsehen\n(keine)'
  );
  parts.push(
    inputs.anniversary.length > 0
      ? `## Heute vor einem Jahr gepostet\n${inputs.anniversary.map((p, i) => postLine(`J${i + 1}`, p)).join('\n\n')}`
      : '## Heute vor einem Jahr gepostet\n(keine)'
  );
  if (inputs.memoryLines) parts.push(`## Gedächtnis der Person\n${inputs.memoryLines}`);
  parts.push(
    inputs.threadTail.length > 0
      ? `## Bisheriger Chat (älteste zuerst)\n${inputs.threadTail.map((m) => `${m.role === 'user' ? 'Person' : 'Du'}: ${m.content}`).join('\n')}`
      : '## Bisheriger Chat\n(leer)'
  );
  return parts.join('\n\n');
}

const TOOL_SCHEMA = {
  type: 'object',
  properties: {
    post: { type: 'boolean', description: 'true nur bei einem konkreten, neuen Anlass' },
    message: { type: 'string', description: 'Die Nachricht an die Person (leer bei post=false)' },
    reason: { type: 'string', description: 'Ein Satz: warum schreiben bzw. warum schweigen' },
    refs: {
      type: 'array',
      items: { type: 'string' },
      description: 'Kennungen der Posts, auf die sich die Nachricht stützt, z. B. "J2", "N5"',
    },
  },
  required: ['post', 'message', 'reason', 'refs'],
};

export function validateDecision(
  input: unknown,
  known: ReadonlySet<string>
): StructuredValidation<Decision> {
  const o = (input ?? {}) as Record<string, unknown>;
  if (typeof o.post !== 'boolean') return { ok: false, error: '`post` muss true oder false sein.' };
  const reason = typeof o.reason === 'string' ? o.reason.trim() : '';
  if (!reason) return { ok: false, error: '`reason` fehlt.' };
  const refs = Array.isArray(o.refs)
    ? o.refs.filter((r): r is string => typeof r === 'string')
    : [];
  const unknown = refs.filter((r) => !known.has(r));
  if (unknown.length > 0) {
    return {
      ok: false,
      error: `Unbekannte Kennung(en): ${unknown.join(', ')}. Nimm nur vorgelegte.`,
    };
  }
  if (!o.post) return { ok: true, value: { post: false, message: '', reason, refs: [] } };
  const message = typeof o.message === 'string' ? o.message.trim() : '';
  if (!message) return { ok: false, error: 'Bei post=true braucht es eine Nachricht.' };
  if (message.length > MESSAGE_MAX) {
    return { ok: false, error: `Die Nachricht ist zu lang (max. ${MESSAGE_MAX} Zeichen).` };
  }
  if (refs.length === 0) {
    return { ok: false, error: 'Eine Nachricht braucht mindestens einen Verweis auf einen Post.' };
  }
  if (/https?:\/\//i.test(message)) {
    return {
      ok: false,
      error: 'Keine Links in die Nachricht schreiben — die Links hängt das System an.',
    };
  }
  return { ok: true, value: { post: true, message, reason, refs: refs.slice(0, MAX_REFS) } };
}

/** Die Nachricht plus die Belege als Liste — Konto, Datum und Link aus der Nutzlast. */
export function composeMessage(decision: Decision, byTag: ReadonlyMap<string, SocialPost>): string {
  const lines = decision.refs
    .map((tag) => byTag.get(tag))
    .filter((p): p is SocialPost => p != null)
    .map((p) => {
      const date = new Date(p.publishedAt).toLocaleDateString('de-DE', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'Europe/Berlin',
      });
      const who = p.account ? `@${p.account}` : p.platform;
      return `- [${who}, ${date}](${p.url})`;
    });
  return lines.length > 0 ? `${decision.message}\n\n${lines.join('\n')}` : decision.message;
}

// ── Lauf ────────────────────────────────────────────────────────────────────

async function decide(
  inputs: Inputs,
  day: string,
  system: string,
  userId: string
): Promise<{
  decision: Decision;
  byTag: Map<string, SocialPost>;
} | null> {
  const byTag = new Map<string, SocialPost>();
  inputs.recent.forEach((p, i) => byTag.set(`N${i + 1}`, p));
  inputs.anniversary.forEach((p, i) => byTag.set(`J${i + 1}`, p));
  const known = new Set(byTag.keys());
  const prompt = buildPrompt(inputs, day);
  const result = await runWithUsageContext(
    { req: { user: { id: userId } }, feature: 'friends' },
    () =>
      aiObject<Decision>({
        lane: FRIENDS_LANE,
        pinned: FRIENDS_MODEL,
        system,
        prompt,
        toolName: 'friend_entscheidung',
        toolDescription: 'Entscheide, ob du der Person heute schreibst, und gib die Nachricht ab.',
        schema: TOOL_SCHEMA,
        validate: (input) => validateDecision(input, known),
        temperature: 0.5,
        maxOutputTokens: 4000,
        timeoutMs: TIMEOUT_MS,
        attempts: 2,
        label: 'friends:proactive',
      })
  );
  return result.ok ? { decision: result.data, byTag } : null;
}

/** Nachricht anhängen — nur wenn seit dem Lesen niemand im Thread geschrieben hat. */
async function appendMessage(
  threadId: string,
  userId: string,
  friendId: FriendId,
  expectedLast: string | null,
  content: string,
  refs: string[]
): Promise<boolean> {
  // Eigener Halter: ein laufender Turn der Person (anderer Halter) gewinnt, der
  // Lauf schreibt dann nicht dazwischen.
  const lease = await acquireThreadRun(threadId, `friend:${friendId}`, randomUUID());
  if (!lease) return false;
  try {
    const db = getPostgresInstance();
    return await db.transaction(async (client) => {
      const last = await client.query(
        `SELECT id FROM chat_messages WHERE thread_id = $1 AND content IS NOT NULL
         ORDER BY created_at DESC LIMIT 1`,
        [threadId]
      );
      const lastId = (last.rows[0] as { id: string } | undefined)?.id ?? null;
      if (lastId !== expectedLast) return false;
      await client.query(
        `INSERT INTO chat_messages (thread_id, role, content, tool_results, user_id)
         VALUES ($1, 'assistant', $2, $3, NULL)`,
        [threadId, content, JSON.stringify({ intent: FRIEND_PROACTIVE_INTENT, friendId, refs })]
      );
      await client.query(
        `UPDATE chat_threads SET updated_at = NOW() WHERE id = $1 AND user_id = $2`,
        [threadId, userId]
      );
      return true;
    });
  } finally {
    await lease.release();
  }
}

/**
 * Ein Lauf für eine Person und einen Friend. Wirft nicht: ein Fehler landet als
 * `failed` im Ledger (nach zehn Minuten neu versuchbar).
 */
export async function runFriendProactive(
  userId: string,
  friendId: FriendId,
  opts: { now?: Date; force?: boolean } = {}
): Promise<FriendRunResponse | null> {
  const now = opts.now ?? new Date();
  const day = berlinDay(now);

  const profile = await loadBriefingProfile(userId);
  if (!profile || !profile.hasConsent) return null;
  const thread = await findFriendThread(userId, friendId);
  if (!thread) return null;
  if (!(await claim(userId, friendId, day, opts.force === true))) return null;

  try {
    const system = getInternalFriendPrompt(`${friendId}-proaktiv`);
    if (!system) {
      log.error(`no internal brief friends/${friendId}-proaktiv.md — run skipped`);
      return await finish(userId, friendId, day, 'failed', 'Auftrag fehlt (internes Repo)');
    }

    const country = profile.locale === 'de-AT' ? 'AT' : 'DE';
    const since = (await previousRunDay(userId, friendId, day)) ?? shiftDay(day, -2);
    const lv = lvForRoles(profile.roles, profile.locale);
    const anniversary = anniversaryWindow(day);
    const [national, regional, yearAgo, tail, memoryLines] = await Promise.all([
      readSocialPosts({ since, country, limit: RECENT_LIMIT }),
      lv
        ? Promise.all(
            lv.codes.map((code) => readSocialPosts({ since, landesverband: code, limit: LV_LIMIT }))
          ).then((lists) => lists.flat())
        : Promise.resolve([]),
      readSocialPosts({ ...anniversary, country, limit: ANNIVERSARY_LIMIT }),
      loadThreadTail(thread.threadId),
      loadMemoryLines(userId),
    ]);

    const inputs: Inputs = {
      locale: profile.locale,
      firstName: profile.firstName,
      lvName: lv?.name ?? null,
      recent: dedupe([...regional, ...national]).slice(0, RECENT_LIMIT),
      anniversary: yearAgo,
      threadTail: tail.tail,
      memoryLines,
    };
    if (inputs.recent.length === 0 && inputs.anniversary.length === 0) {
      return await finish(
        userId,
        friendId,
        day,
        'silent',
        'Keine neuen Posts und nichts von vor einem Jahr.'
      );
    }

    const decided = await decide(inputs, day, system, userId);
    if (!decided)
      return await finish(userId, friendId, day, 'failed', 'Keine gültige Modellantwort');
    const { decision, byTag } = decided;
    const refUrls = decision.refs.map((t) => byTag.get(t)?.url).filter((u): u is string => !!u);
    if (!decision.post) {
      return await finish(userId, friendId, day, 'silent', decision.reason, refUrls);
    }

    const content = composeMessage(decision, byTag);
    const written = await appendMessage(
      thread.threadId,
      userId,
      friendId,
      tail.lastMessageId,
      content,
      refUrls
    );
    if (!written) {
      return await finish(
        userId,
        friendId,
        day,
        'silent',
        'Die Person schrieb gerade im Thread — nicht dazwischen gefunkt.',
        refUrls
      );
    }

    await createNotification({
      userId,
      type: 'friend_message',
      title: `${thread.threadTitle} hat dir geschrieben`,
      body: decision.message.slice(0, 160),
      actionUrl: `/chat/${buildChatThreadSlug(thread.threadTitle, thread.slugSuffix)}`,
      groupKey: `friend-${friendId}-${day}`,
      metadata: { threadId: thread.threadId, friendId, day },
    }).catch((error: unknown) => {
      log.warn(`friend notification failed user=${userId}: ${(error as Error).message}`);
    });

    log.info(
      `friend message posted user=${userId} friend=${friendId} refs=${decision.refs.join(',')}`
    );
    return await finish(userId, friendId, day, 'posted', decision.reason, refUrls, thread.threadId);
  } catch (error) {
    log.error(`friend run failed user=${userId} friend=${friendId}: ${(error as Error).message}`);
    return await finish(userId, friendId, day, 'failed', (error as Error).message).catch(
      () => null
    );
  }
}
