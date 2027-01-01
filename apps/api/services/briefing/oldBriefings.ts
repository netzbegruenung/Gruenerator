/**
 * Was die Threads des früheren Tagesbriefings (`daily_briefings`) noch brauchen.
 * Neue entstehen nicht mehr: das Briefing schreibt jetzt Groala
 * (`services/friends/assistenz/`).
 */
import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { markGroupAsRead } from '../notifications/NotificationService.js';

/** Die Person hat ein altes Briefing geöffnet: Ledger und Glocke zugleich. */
export async function markBriefingOpened(userId: string, threadId: string): Promise<boolean> {
  const rows = (await getPostgresInstance().query(
    `UPDATE daily_briefings SET opened_at = COALESCE(opened_at, NOW()), updated_at = NOW()
     WHERE user_id = $1 AND thread_id = $2
     RETURNING day::text AS day`,
    [userId, threadId]
  )) as Array<{ day: string }>;
  const row = rows[0];
  if (!row) return false;
  await markGroupAsRead(`daily-briefing-${row.day}`, userId);
  return true;
}
