/**
 * Der Takt der proaktiven Friend-Läufe: je Friend eine eigene Warteschlange,
 * damit Solis langsame Läufe Groala nicht aufhalten. Der Claim im Ledger
 * (`friendLedger.ts`) hält auch, wenn mehrere Cluster-Worker dieselbe Liste
 * sehen.
 *
 * Anlass (`dueOccasionRuns`, Soli): alle zehn Minuten, von 08:00 bis 20:00
 * Europe/Berlin (`FRIEND_RUN_HOURS`), nach dem nächtlichen Social-Sync (03:00
 * UTC). Kandidat ist, wer den Friend in den letzten 14 Tagen angefasst hat
 * (geschrieben, eine Nachricht geöffnet, eine Einstellung geändert oder den
 * Chat angelegt) — wer den Friend vergessen hat, bekommt
 * keine Nachrichten in einen Thread, den niemand mehr liest.
 *
 * Täglich (`dueDailyRuns`, Groala): jede Minute. Vorausgerechnet wird nur, wo es
 * etwas bringt — zur gewählten Uhrzeit (bis 19 Uhr) für Personen mit Mail oder
 * mit Push samt angemeldetem Gerät, die den Chat in den letzten 14 Tagen
 * geöffnet oder beschrieben haben. Alle anderen bekommen das Briefing beim
 * ersten Besuch (`friendVisit.ts`). Gescheiterte und zurückgelegte Läufe holt
 * der Takt für alle nach, vom frühesten Beginn des Friends bis 19 Uhr.
 *
 * Gemeinsam: nur mit KI-Einwilligung; Friends, die `FRIEND_ACCESS` nicht für
 * alle öffnet, nur für Instanz-Admins (dieselbe Regel wie `isInstanceAdmin`:
 * Profil-Flag oder `ADMIN_EMAILS`), schon in der Abfrage — sonst verstopften
 * Nicht-Admins den Stapel bei jedem Takt. Wer „Meldet sich von selbst"
 * ausgeschaltet hat oder von der Fehlerbremse abgeschaltet wurde, läuft nicht.
 */
import { FRIEND_RUN_HOURS, friendIdSchema, type FriendId } from '@gruenerator/contracts';

import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { adminEmailList } from '../../utils/adminEmails.js';
import { createIntervalWorker } from '../../utils/intervalWorker.js';
import { createLogger } from '../../utils/logger.js';
import { berlinDay, berlinHour, weekdayOf } from '../briefing/time.js';
import { runPool } from '../scrapers/parliament/concurrency.js';

import { FRIEND_ACCESS } from './friendAccess.js';
import { runRetryDue } from './friendLedger.js';
import { FRIEND_PREF_DEFAULTS } from './friendPrefs.js';
import { FRIEND_RUNTIMES } from './friendRuntimes.js';
import { detectPostedSuggestions } from './postedDetection.js';
import { runFriendProactive } from './proactiveRun.js';

const log = createLogger('FriendWorker');

const ACTIVE_DAYS = 14;
const MINUTE_MS = 60 * 1000;
export const FRIEND_QUEUES: Record<
  FriendId,
  { intervalMs: number; batch: number; concurrency: number }
> = {
  // Gemessen 01.01.2027: im Schnitt 6 s je Lauf, mit Sharepic bis 17 s. 25 Läufe
  // passen damit nacheinander in die zehn Minuten.
  social: { intervalMs: 10 * MINUTE_MS, batch: 25, concurrency: 1 },
  // Zielzahl: 1.000 Briefings in 30 Minuten (`evals/friends/measureBriefingThroughput.ts`).
  assistenz: { intervalMs: MINUTE_MS, batch: 200, concurrency: 8 },
};

/** Ob `p` (profiles) den Friend benutzen darf; `$n`/`$n+1` sind `accessParams`. */
const accessSql = (open: string, emails: string): string =>
  `(${open}::boolean OR p.is_admin = true OR lower(p.email) = ANY(${emails}::text[]))`;
const accessParams = (friendId: FriendId): [boolean, string[]] => [
  FRIEND_ACCESS[friendId] === 'alle',
  adminEmailList(),
];

export async function dueOccasionRuns(
  friendId: FriendId,
  day: string,
  hour: number,
  limit: number
): Promise<string[]> {
  const rows = (await getPostgresInstance().query(
    `SELECT t.user_id::text AS user_id
     FROM chat_threads t
     JOIN profiles p ON p.id = t.user_id AND p.ai_consent_at IS NOT NULL
     WHERE t.friend_id = $1 AND t.deleted_at IS NULL
       AND ${accessSql('$2', '$3')}
       AND (
         t.created_at > NOW() - INTERVAL '${ACTIVE_DAYS} days'
         OR EXISTS (
           SELECT 1 FROM chat_messages m
           WHERE m.thread_id = t.id AND m.role = 'user'
             AND m.created_at > NOW() - INTERVAL '${ACTIVE_DAYS} days'
         )
         OR EXISTS (
           SELECT 1 FROM friend_runs o
           WHERE o.user_id = t.user_id AND o.friend_id = t.friend_id
             AND o.opened_at > NOW() - INTERVAL '${ACTIVE_DAYS} days'
         )
         OR EXISTS (
           SELECT 1 FROM friend_hints h
           WHERE h.user_id = t.user_id AND h.friend_id = t.friend_id
             AND h.opened_at > NOW() - INTERVAL '${ACTIVE_DAYS} days'
         )
         OR EXISTS (
           SELECT 1 FROM friend_prefs fa
           WHERE fa.user_id = t.user_id AND fa.friend_id = t.friend_id
             AND fa.updated_at > NOW() - INTERVAL '${ACTIVE_DAYS} days'
         )
       )
       AND NOT EXISTS (
         SELECT 1 FROM friend_prefs fp
         WHERE fp.user_id = t.user_id AND fp.friend_id = t.friend_id
           AND fp.proactive = false
       )
       AND COALESCE(
         (SELECT fp.run_hour FROM friend_prefs fp
           WHERE fp.user_id = t.user_id AND fp.friend_id = t.friend_id),
         $4::int
       ) <= $5
       AND NOT EXISTS (
         SELECT 1 FROM friend_runs r
         WHERE r.user_id = t.user_id AND r.friend_id = t.friend_id AND r.day = $6
           AND NOT ${runRetryDue('r')}
       )
     LIMIT $7`,
    [friendId, ...accessParams(friendId), FRIEND_RUN_HOURS[friendId].start, hour, day, limit]
  )) as Array<{ user_id: string }>;
  return rows.map((r) => r.user_id);
}

/**
 * Wer heute an der Reihe ist, vom Profil aus: den Chat gibt es vor dem ersten
 * Briefing noch nicht. Ohne Einstellungszeile gilt der Briefing-Schalter im
 * Profil (`getFriendPrefs`). „Lebendes Gerät" wie in `pushDelivery.ts`.
 */
export async function dueDailyRuns(
  friendId: FriendId,
  now: Date,
  limit: number
): Promise<string[]> {
  const day = berlinDay(now);
  const { start, last } = FRIEND_RUN_HOURS[friendId];
  const defaults = FRIEND_PREF_DEFAULTS[friendId];
  const rows = (await getPostgresInstance().query(
    `SELECT p.id::text AS user_id
     FROM profiles p
     LEFT JOIN friend_prefs fp ON fp.user_id = p.id AND fp.friend_id = $1
     LEFT JOIN friend_runs r ON r.user_id = p.id AND r.friend_id = $1 AND r.day = $2
     LEFT JOIN chat_threads t ON t.user_id = p.id AND t.friend_id = $1 AND t.deleted_at IS NULL
     WHERE p.ai_consent_at IS NOT NULL
       AND ${accessSql('$3', '$4')}
       AND COALESCE(fp.proactive, p.proactive_briefing_enabled) = true
       AND $5::int = ANY(COALESCE(fp.weekdays, $6::smallint[]))
       AND (
         (r.user_id IS NOT NULL AND ${runRetryDue('r')})
         OR (
           r.user_id IS NULL
           AND $7::int BETWEEN COALESCE(fp.run_hour, $8::int) AND $9::int
           AND (
             COALESCE(fp.email, $10::boolean)
             OR (COALESCE(fp.push, $11::boolean) AND EXISTS (
               SELECT 1 FROM push_devices d
               LEFT JOIN ba_sessions s ON s.id = d.session_id
               WHERE d.user_id = p.id AND (d.session_id IS NULL OR s.expires_at > NOW())
             ))
           )
           AND (
             (t.id IS NULL AND NOT EXISTS (
               SELECT 1 FROM friend_runs g
               WHERE g.user_id = p.id AND g.friend_id = $1 AND g.outcome = 'posted'
             ))
             OR t.created_at > NOW() - INTERVAL '${ACTIVE_DAYS} days'
             OR EXISTS (
               SELECT 1 FROM friend_runs o
               WHERE o.user_id = p.id AND o.friend_id = $1
                 AND o.opened_at > NOW() - INTERVAL '${ACTIVE_DAYS} days'
             )
             OR EXISTS (
               SELECT 1 FROM friend_hints h
               WHERE h.user_id = p.id AND h.friend_id = $1
                 AND h.opened_at > NOW() - INTERVAL '${ACTIVE_DAYS} days'
             )
             OR EXISTS (
               SELECT 1 FROM chat_messages m
               WHERE m.thread_id = t.id AND m.role = 'user'
                 AND m.created_at > NOW() - INTERVAL '${ACTIVE_DAYS} days'
             )
           )
         )
       )
     ORDER BY random()
     LIMIT $12`,
    [
      friendId,
      day,
      ...accessParams(friendId),
      weekdayOf(day),
      defaults.weekdays,
      berlinHour(now),
      start,
      last,
      defaults.email,
      defaults.push,
      limit,
    ]
  )) as Array<{ user_id: string }>;
  return rows.map((r) => r.user_id);
}

/** Ein Takt eines Friends; gibt zurück, wie viele fällig waren. */
export async function runFriendTick(friendId: FriendId, now = new Date()): Promise<number> {
  const daily = FRIEND_RUNTIMES[friendId].rhythm === 'daily';
  const hour = berlinHour(now);
  const { first, last } = FRIEND_RUN_HOURS[friendId];
  // Abends auch keine Wiederholung mehr: sonst klingelt das Handy um 23 Uhr. Der
  // nächste Besuch versucht es trotzdem.
  if (hour < first || hour > last) return 0;
  const { batch, concurrency } = FRIEND_QUEUES[friendId];
  const due = daily
    ? await dueDailyRuns(friendId, now, batch)
    : await dueOccasionRuns(friendId, berlinDay(now), hour, batch);
  let stopped = false;
  try {
    await runPool(due, concurrency, async (userId) => {
      if (stopped) return;
      try {
        const result = await runFriendProactive(userId, friendId, { now });
        if (!result || result === 'deferred') return;
        log.info(`friend run user=${userId} friend=${friendId} → ${result.outcome}`);
        // Sammlung, Auftrag oder Anbieter fehlen allen: nicht die ganze Liste
        // durchscheitern lassen. Der nächste Takt probiert es neu.
        if (result.shared) {
          stopped = true;
          log.warn(
            `shared outage (${result.reason ?? 'unbekannt'}) — tick stopped friend=${friendId}`
          );
        }
      } catch (error) {
        // Nicht werfen: die anderen Läufe des Takts liefen sonst unbeaufsichtigt weiter.
        log.error(
          `friend run threw user=${userId} friend=${friendId}: ${(error as Error).message}`
        );
      }
    });
  } finally {
    // Nach den Läufen, ohne zu warten: die Erkennung pausiert nie einen Friend
    // und bricht den Takt nicht.
    if (friendId === 'social') {
      void detectPostedSuggestions()
        .then((n) => n > 0 && log.info(`posted detected: ${n}`))
        .catch((err: Error) => log.warn(`posted detection: ${err.message}`));
    }
  }
  return due.length;
}

const workers = friendIdSchema.options.map((friendId) =>
  createIntervalWorker({
    name: `FriendWorker:${friendId}`,
    intervalMs: FRIEND_QUEUES[friendId].intervalMs,
    initialDelayMs: 90_000,
    tick: async () => {
      await runFriendTick(friendId);
    },
  })
);

export function startFriendWorker(): void {
  for (const worker of workers) worker.start();
}

export function stopFriendWorker(): void {
  for (const worker of workers) worker.stop();
}
