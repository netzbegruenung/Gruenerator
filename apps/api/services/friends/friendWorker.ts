/**
 * Der Takt der proaktiven Friend-Läufe: alle zehn Minuten nachsehen, wer heute
 * noch keinen Lauf hatte, und den Lauf starten — je Friend erst ab seinem
 * Beginn (`FRIEND_RUN_HOURS`, Europe/Berlin), also nicht mitten in der Nacht;
 * Soli ab 08:00, nach dem nächtlichen Social-Sync (03:00 UTC). Der Claim im
 * Ledger (`friendLedger.ts`) hält auch, wenn mehrere Cluster-Worker dieselbe
 * Liste sehen.
 *
 * Kandidat ist, wer einen Friend-Thread hat, die KI-Einwilligung gegeben hat und
 * den Thread in den letzten 14 Tagen angefasst hat (eigene Nachricht oder
 * angelegt) — wer den Friend vergessen hat, bekommt keine täglichen Nachrichten
 * in einen Thread, den niemand mehr liest. Friends, die `FRIEND_ACCESS` nicht
 * für alle öffnet, laufen nur für Instanz-Admins (dieselbe Regel wie
 * `isInstanceAdmin`: Profil-Flag oder `ADMIN_EMAILS`), schon in der Abfrage —
 * sonst verstopften Nicht-Admins den Stapel bei jedem Takt.
 *
 * Ein fehlgeschlagener oder liegen gebliebener Lauf kommt nach seiner Wartezeit
 * wieder dran (`runRetryDue`); wer „Meldet sich von selbst" ausgeschaltet hat oder von der
 * Fehlerbremse abgeschaltet wurde (`friend_prefs.proactive = false`), nicht;
 * wer eine Uhrzeit gewählt hat (`friend_prefs.run_hour`), erst ab dieser Stunde.
 */
import { FRIEND_RUN_HOURS, friendIdSchema } from '@gruenerator/contracts';

import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { adminEmailList } from '../../utils/adminEmails.js';
import { createIntervalWorker } from '../../utils/intervalWorker.js';
import { createLogger } from '../../utils/logger.js';
import { berlinDay, berlinHour } from '../briefing/time.js';

import { FRIEND_ACCESS } from './friendAccess.js';
import { runRetryDue } from './friendLedger.js';
import { FRIEND_RUNTIMES } from './friendRuntimes.js';
import { detectPostedSuggestions } from './postedDetection.js';
import { runFriendProactive } from './proactiveRun.js';

const log = createLogger('FriendWorker');

const CHECK_INTERVAL_MS = 10 * 60 * 1000;
const SCHEDULED = friendIdSchema.options.filter((id) => FRIEND_RUNTIMES[id].scheduled);
const FIRST_HOUR = Math.min(...SCHEDULED.map((id) => FRIEND_RUN_HOURS[id].first));
const LAST_HOUR = Math.max(...SCHEDULED.map((id) => FRIEND_RUN_HOURS[id].last)) + 1;
/** Ab welcher Stunde ein Friend ohne gewählte Uhrzeit läuft; wer hier fehlt, läuft nicht. */
const START_HOURS = JSON.stringify(
  Object.fromEntries(SCHEDULED.map((id) => [id, FRIEND_RUN_HOURS[id].start]))
);
const ACTIVE_DAYS = 14;
const BATCH = 25;
const OPEN_TO_ALL = friendIdSchema.options.filter((id) => FRIEND_ACCESS[id] === 'alle');

export async function dueCandidates(
  day: string,
  hour: number
): Promise<Array<{ user_id: string; friend_id: string }>> {
  return (await getPostgresInstance().query(
    `SELECT t.user_id::text AS user_id, t.friend_id
     FROM chat_threads t
     JOIN profiles p ON p.id = t.user_id AND p.ai_consent_at IS NOT NULL
     WHERE t.friend_id IS NOT NULL AND t.deleted_at IS NULL
       AND (t.friend_id = ANY($2::text[]) OR p.is_admin = true OR lower(p.email) = ANY($3::text[]))
       AND (
         t.created_at > NOW() - INTERVAL '${ACTIVE_DAYS} days'
         OR EXISTS (
           SELECT 1 FROM chat_messages m
           WHERE m.thread_id = t.id AND m.role = 'user'
             AND m.created_at > NOW() - INTERVAL '${ACTIVE_DAYS} days'
         )
       )
       AND NOT EXISTS (
         SELECT 1 FROM friend_prefs fp
         WHERE fp.user_id = t.user_id AND fp.friend_id = t.friend_id
           AND fp.proactive = false
       )
       AND $5::jsonb ? t.friend_id
       AND COALESCE(
         (SELECT fp.run_hour FROM friend_prefs fp
           WHERE fp.user_id = t.user_id AND fp.friend_id = t.friend_id),
         ($5::jsonb ->> t.friend_id)::int
       ) <= $4
       AND NOT EXISTS (
         SELECT 1 FROM friend_runs r
         WHERE r.user_id = t.user_id AND r.friend_id = t.friend_id AND r.day = $1
           AND NOT ${runRetryDue('r')}
       )
     LIMIT ${BATCH}`,
    [day, OPEN_TO_ALL, adminEmailList(), hour, START_HOURS]
  )) as Array<{ user_id: string; friend_id: string }>;
}

const worker = createIntervalWorker({
  name: 'FriendWorker',
  intervalMs: CHECK_INTERVAL_MS,
  initialDelayMs: 90_000,
  tick: async () => {
    const now = new Date();
    const hour = berlinHour(now);
    if (hour < FIRST_HOUR || hour >= LAST_HOUR) return;
    const day = berlinDay(now);
    const due = await dueCandidates(day, hour);
    // Nacheinander: jeder Lauf hält einen Modell-Slot, und der Claim verhindert,
    // dass ein langsamer Durchgang im nächsten Takt doppelt startet.
    try {
      for (const row of due) {
        const friendId = friendIdSchema.safeParse(row.friend_id);
        if (!friendId.success) continue;
        const result = await runFriendProactive(row.user_id, friendId.data, { now });
        if (!result || result === 'deferred') continue;
        log.info(`friend run user=${row.user_id} friend=${friendId.data} → ${result.outcome}`);
        // Sammlung, Auftrag oder Anbieter fehlen allen: nicht die ganze Liste
        // durchscheitern lassen. Der nächste Takt probiert es mit einer Person neu.
        if (result.shared) {
          log.warn(`shared outage (${result.reason ?? 'unbekannt'}) — tick stopped`);
          break;
        }
      }
    } finally {
      // Nach den Läufen, ohne zu warten: die Erkennung pausiert nie einen Friend
      // und bricht den Takt nicht.
      void detectPostedSuggestions()
        .then((n) => n > 0 && log.info(`posted detected: ${n}`))
        .catch((err: Error) => log.warn(`posted detection: ${err.message}`));
    }
  },
});

export function startFriendWorker(): void {
  worker.start();
}

export function stopFriendWorker(): void {
  worker.stop();
}
