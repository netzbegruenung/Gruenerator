/**
 * Der Ledger `friend_runs` (PK Person, Friend, Tag) ist der Claim — höchstens
 * ein Lauf und damit höchstens eine Nachricht je Tag, auch über Cluster-Worker.
 * Seine Zeilen sind zugleich die „Aktivität", die der Thread zeigt.
 */
import {
  type FriendId,
  type FriendRunResponse,
  type FriendSuggestionKind,
  type TopicCategory,
} from '@gruenerator/contracts';
import { buildChatThreadSlug } from '@gruenerator/shared/utils';

import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { createLogger } from '../../utils/logger.js';
import { berlinDay } from '../briefing/time.js';
import { createNotification } from '../notifications/NotificationService.js';

import { setFriendProactive } from './friendPrefs.js';

const log = createLogger('friends:proactive');

/** Ab diesem Alter gilt ein `pending`-Claim als liegen geblieben. */
const STALE_CLAIM_INTERVAL = '10 minutes';
export const REASON_MAX = 240;
/** Ab so vielen Fehlschlägen an einem Tag schaltet sich der Friend ab. */
export const MAX_ATTEMPTS = 5;
/** So weit zurück zählt, was ein Lauf schon vorgelegt hat. */
const SEEN_DAYS = 30;

/**
 * SQL-Bedingung: ein fehlgeschlagener Lauf von heute ist wieder dran. Wartezeit
 * 15 min · 2^(Versuche − 1), höchstens 4 h. `t` ist der Tabellenname oder Alias.
 */
export function failedRunDue(t: string): string {
  return `(${t}.outcome = 'failed' AND ${t}.attempts < ${MAX_ATTEMPTS}
    AND ${t}.updated_at < NOW() - LEAST(15 * POWER(2, ${t}.attempts - 1), 240) * INTERVAL '1 minute')`;
}

/**
 * SQL-Bedingung: der Lauf von heute darf noch einmal beansprucht werden — ein
 * fälliger Fehlschlag oder ein `pending`, das liegen blieb (Prozess mitten im
 * Lauf beendet). Claim und Worker fragen dasselbe: was der Worker nicht
 * vorschlägt, übernimmt niemand.
 */
export function runRetryDue(t: string): string {
  return `(${failedRunDue(t)}
    OR (${t}.outcome = 'pending' AND ${t}.attempts < ${MAX_ATTEMPTS}
        AND ${t}.updated_at < NOW() - INTERVAL '${STALE_CLAIM_INTERVAL}'))`;
}

/** Ein Ausfall, der nicht an der Person hängt: Sammlung, Auftrag oder Anbieter. */
export class SharedOutage extends Error {}

/**
 * Was ein Lauf zurückgibt; `shared` = der Fehlschlag trifft alle (`SharedOutage`),
 * `hinted` = ohne Briefing, aber mit neuen Hinweisen im Chat.
 */
export type FriendRunResult = FriendRunResponse & { shared: boolean; hinted?: boolean };

// ── Ledger ──────────────────────────────────────────────────────────────────

/** Ob es für diesen Tag schon einen Lauf gibt, gleich mit welchem Ausgang. */
export async function hasRun(userId: string, friendId: FriendId, day: string): Promise<boolean> {
  const rows = (await getPostgresInstance().query(
    `SELECT 1 FROM friend_runs WHERE user_id = $1 AND friend_id = $2 AND day = $3`,
    [userId, friendId, day]
  )) as unknown[];
  return rows.length > 0;
}

/** Den Lauf von heute beanspruchen; gibt die Nummer dieses Versuchs zurück, sonst null. */
export async function claim(
  userId: string,
  friendId: FriendId,
  day: string,
  force: boolean
): Promise<number | null> {
  const db = getPostgresInstance();
  if (force) {
    await db.query(`DELETE FROM friend_runs WHERE user_id = $1 AND friend_id = $2 AND day = $3`, [
      userId,
      friendId,
      day,
    ]);
  }
  const rows = (await db.query(
    `INSERT INTO friend_runs (user_id, friend_id, day, outcome) VALUES ($1, $2, $3, 'pending')
     ON CONFLICT (user_id, friend_id, day) DO UPDATE
       SET outcome = 'pending', attempts = friend_runs.attempts + 1, updated_at = NOW()
       WHERE ${runRetryDue('friend_runs')}
     RETURNING attempts`,
    [userId, friendId, day]
  )) as Array<{ attempts: number }>;
  return rows[0]?.attempts ?? null;
}

export interface Finish {
  refs?: string[];
  seen?: string[];
  threadId?: string | null;
  messageId?: string | null;
  /** Merkmale des Vorschlags; nur bei `posted` gesetzt, sonst bleiben die Spalten wie sie sind. */
  kind?: FriendSuggestionKind | null;
  topic?: TopicCategory | null;
  landesverband?: string | null;
  locale?: 'de-DE' | 'de-AT' | null;
  sharepicVariantId?: string | null;
}

export const FINISH_SQL = `UPDATE friend_runs SET outcome = $4, reason = $5, refs = $6, seen = $7,
       thread_id = COALESCE($8, thread_id), message_id = COALESCE($9, message_id),
       kind = COALESCE($10, kind), topic = COALESCE($11, topic),
       landesverband = COALESCE($12, landesverband), locale = COALESCE($13, locale),
       sharepic_variant_id = COALESCE($14, sharepic_variant_id), updated_at = NOW()
     WHERE user_id = $1 AND friend_id = $2 AND day = $3`;

export function finishParams(
  userId: string,
  friendId: FriendId,
  day: string,
  outcome: 'posted' | 'silent' | 'failed',
  reason: string,
  extra: Finish
): unknown[] {
  return [
    userId,
    friendId,
    day,
    outcome,
    reason.slice(0, REASON_MAX),
    JSON.stringify(extra.refs ?? []),
    JSON.stringify(extra.seen ?? []),
    extra.threadId ?? null,
    extra.messageId ?? null,
    extra.kind ?? null,
    extra.topic ?? null,
    extra.landesverband ?? null,
    extra.locale ?? null,
    extra.sharepicVariantId ?? null,
  ];
}

export async function finish(
  userId: string,
  friendId: FriendId,
  day: string,
  outcome: 'posted' | 'silent' | 'failed',
  reason: string,
  extra: Finish = {}
): Promise<FriendRunResult> {
  await getPostgresInstance().query(
    FINISH_SQL,
    finishParams(userId, friendId, day, outcome, reason, extra)
  );
  return { outcome, reason, shared: false };
}

/**
 * Den Lauf zurücklegen, weil gerade ein Turn läuft: der Claim bleibt `pending`,
 * zählt nicht als Versuch und ist nach `STALE_CLAIM_INTERVAL` wieder fällig.
 */
export async function deferRun(userId: string, friendId: FriendId, day: string): Promise<void> {
  await getPostgresInstance().query(
    `UPDATE friend_runs SET attempts = GREATEST(attempts - 1, 0), updated_at = NOW()
     WHERE user_id = $1 AND friend_id = $2 AND day = $3 AND outcome = 'pending'`,
    [userId, friendId, day]
  );
}

/**
 * Die Person hat den Chat geöffnet (oder geantwortet): alle zugestellten Läufe
 * bis heute und ihre Glocken. `updated_at` bleibt, es ist die Zeit der
 * Aktivität; die Glocke zur Pause bleibt, sie braucht eine Entscheidung.
 */
export async function markFriendOpened(userId: string, friendId: FriendId): Promise<void> {
  const db = getPostgresInstance();
  await db.query(
    `UPDATE friend_runs SET opened_at = NOW()
     WHERE user_id = $1 AND friend_id = $2 AND outcome = 'posted' AND opened_at IS NULL
       AND day <= $3`,
    [userId, friendId, berlinDay(new Date())]
  );
  await db.query(
    `UPDATE friend_hints SET opened_at = NOW()
     WHERE user_id = $1 AND friend_id = $2 AND outcome = 'posted' AND opened_at IS NULL`,
    [userId, friendId]
  );
  await db.query(
    `UPDATE notifications SET is_read = true, read_at = NOW()
     WHERE user_id = $1 AND is_read = false AND type IN ('friend_message', 'daily_briefing')
       AND metadata->>'friendId' = $2`,
    [userId, friendId]
  );
}

/** Wie viele Nachrichten vor `day` in Folge ungeöffnet blieben. */
export async function unopenedStreak(
  userId: string,
  friendId: FriendId,
  day: string
): Promise<number> {
  const rows = (await getPostgresInstance().query(
    `SELECT count(*)::int AS streak FROM friend_runs
     WHERE user_id = $1 AND friend_id = $2 AND outcome = 'posted' AND day < $3::date
       AND day > COALESCE((SELECT max(o.day) FROM friend_runs o
                            WHERE o.user_id = $1 AND o.friend_id = $2 AND o.day < $3::date
                              AND o.opened_at IS NOT NULL), '-infinity'::date)`,
    [userId, friendId, day]
  )) as Array<{ streak: number }>;
  return rows[0]?.streak ?? 0;
}

/** Nach dem letzten erlaubten Fehlschlag: abschalten und es der Person einmal sagen. */
export async function pauseAfterFailures(
  userId: string,
  friendId: FriendId,
  thread: { threadTitle: string; slugSuffix: string },
  reason: string
): Promise<void> {
  await setFriendProactive(userId, friendId, false, 'failures');
  log.warn(`friend paused after ${MAX_ATTEMPTS} failed runs user=${userId} friend=${friendId}`);
  await createNotification({
    userId,
    type: 'friend_attention',
    title: `${thread.threadTitle} meldet sich nicht mehr von selbst`,
    body: `Das Nachsehen ist heute ${MAX_ATTEMPTS}-mal fehlgeschlagen (${reason.slice(0, 80)}). Schalte ihn hier oder in seiner Aktivität wieder ein.`,
    actionUrl: `/chat/${buildChatThreadSlug(thread.threadTitle, thread.slugSuffix)}`,
    groupKey: `friend-${friendId}-paused`,
    metadata: { friendId, paused: true },
  }).catch((error: unknown) => {
    log.warn(`friend pause notification failed user=${userId}: ${(error as Error).message}`);
  });
}

/** URLs und Anlass-Kennungen, die frühere Läufe schon vorgelegt haben (letzte `SEEN_DAYS` Tage). */
export async function loadSeen(
  userId: string,
  friendId: FriendId,
  day: string
): Promise<Set<string>> {
  const rows = (await getPostgresInstance().query(
    `SELECT DISTINCT jsonb_array_elements_text(seen) AS url FROM friend_runs
     WHERE user_id = $1 AND friend_id = $2 AND outcome IN ('posted', 'silent')
       AND day < $3::date AND day >= $3::date - ${SEEN_DAYS}`,
    [userId, friendId, day]
  )) as Array<{ url: string }>;
  return new Set(rows.map((r) => r.url));
}

export async function previousRunDay(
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
