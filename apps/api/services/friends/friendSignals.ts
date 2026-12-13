/**
 * Reaktions-Signale auf einen Friend-Vorschlag (`friend_signals`). Ein Signal
 * gehört an den jüngsten zugestellten Vorschlag, der zur Referenz passt und
 * höchstens `SIGNAL_WINDOW_DAYS` Tage alt ist; spätere werden ignoriert.
 */
import { type FriendSignalKind } from '@gruenerator/contracts';
import { isFriendAgentId } from '@gruenerator/shared/agents';

import { getPostgresInstance } from '../../database/services/PostgresService/PostgresService.js';
import { createLogger } from '../../utils/logger.js';

const log = createLogger('FriendSignals');

export const SIGNAL_WINDOW_DAYS = 7;

export type FriendSignalRef = { messageId: string } | { variantId: string } | { threadId: string };

function refCondition(ref: FriendSignalRef): { sql: string; value: string } {
  if ('messageId' in ref) return { sql: 'message_id = $2::uuid', value: ref.messageId };
  if ('variantId' in ref) return { sql: 'sharepic_variant_id = $2', value: ref.variantId };
  return { sql: 'thread_id = $2::uuid', value: ref.threadId };
}

/** `true`, wenn ein passender Vorschlag existiert (Zeile geschrieben oder schon da). */
export async function recordSignal(
  userId: string,
  ref: FriendSignalRef,
  kind: FriendSignalKind
): Promise<boolean> {
  const db = getPostgresInstance();
  await db.ensureInitialized();
  const { sql, value } = refCondition(ref);
  const rows = (await db.query(
    `WITH target AS (
       SELECT user_id, friend_id, day FROM friend_runs
       WHERE user_id = $1::uuid AND outcome = 'posted' AND ${sql}
         AND day >= CURRENT_DATE - ${SIGNAL_WINDOW_DAYS}
       ORDER BY day DESC LIMIT 1
     ), ins AS (
       INSERT INTO friend_signals (user_id, friend_id, day, kind)
       SELECT user_id, friend_id, day, $3 FROM target
       ON CONFLICT DO NOTHING
     )
     SELECT 1 AS found FROM target`,
    [userId, value, kind]
  )) as unknown[];
  return rows.length > 0;
}

/**
 * Serversignale eines Chat-Turns im Friend-Thread: jede gespeicherte Antwort
 * ist `replied`, ein Turn mit `edit_sharepic` zusätzlich `edited_sharepic`.
 * Wirft nie — ein Signalfehler darf den Chat nicht berühren.
 */
export async function recordFriendTurnSignals(args: {
  threadId: string;
  userId: string;
  agentId: string | null;
  toolNames: string[];
}): Promise<void> {
  if (!isFriendAgentId(args.agentId)) return;
  try {
    const ref = { threadId: args.threadId };
    await recordSignal(args.userId, ref, 'replied');
    if (args.toolNames.includes('edit_sharepic')) {
      await recordSignal(args.userId, ref, 'edited_sharepic');
    }
  } catch (err) {
    log.warn(`[FriendSignals] Turn-Signale nicht geschrieben: ${(err as Error).message}`);
  }
}
