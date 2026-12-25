/**
 * What `@deepresearch` costs, in one place: one Baum out of the shared daily
 * budget per run. The caller books before the research agent starts and gives
 * the booking back when the agent delivered nothing.
 */

import { getTreeBudget } from '../../../services/trees/index.js';
import {
  treeBudgetSpentMessage,
  TreeBudgetUnavailableError,
  type TreeReservation,
} from '../../../services/trees/treeBudget.js';
import { TREE_COST_DEEP_RESEARCH } from '../../../services/trees/treeCosts.js';
import { createLogger } from '../../../utils/logger.js';

const log = createLogger('DeepResearchQuota');

export async function reserveDeepResearch(userId: string): Promise<TreeReservation> {
  return getTreeBudget().reserve(userId, TREE_COST_DEEP_RESEARCH);
}

/**
 * swallow-ok — the release happens after the turn has answered by other means,
 * and losing it to a Redis hiccup is the better trade of the two.
 */
export async function releaseDeepResearch(userId: string, day: string): Promise<void> {
  try {
    await getTreeBudget().release(userId, TREE_COST_DEEP_RESEARCH, day);
  } catch (error) {
    log.error(`[DeepResearchQuota] Rückbuchung fehlgeschlagen: ${String(error)}`);
  }
}

/** The answer when the agent could not deliver: no quick web answer in place of a report. */
export const DEEP_RESEARCH_UNAVAILABLE_ANSWER =
  'Die Tiefenrecherche konnte diesmal keinen Bericht liefern. Dein Kontingent bleibt erhalten — versuch es bitte später noch einmal.';

/** The one refusal message, so no path can name a different number. */
export function deepResearchQuotaSpentMessage(
  reservation: Exclude<TreeReservation, { ok: true }>
): string {
  const fallback = 'Ich habe stattdessen normal recherchiert.';
  if (reservation.reason === 'exceeded') {
    return `${treeBudgetSpentMessage(reservation.status, TREE_COST_DEEP_RESEARCH)} ${fallback}`;
  }
  return `${new TreeBudgetUnavailableError().message} ${fallback}`;
}
