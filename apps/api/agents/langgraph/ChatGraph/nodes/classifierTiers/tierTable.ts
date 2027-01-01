/**
 * The classifier's tiers in the order they are asked. The first one that
 * returns a decision claims the turn.
 *
 * The order is behaviour: a tier may rely on everything above it having passed.
 */

import {
  createAgenturaItem,
  editCurrentBoard,
  editCurrentDocument,
  modifyMentionedBoard,
  modifyMentionedDocument,
} from './mutationTiers.js';

import type { TierDecision, TurnFacts } from './turnFacts.js';

interface ClassifierTier {
  id: string;
  /** Claims the turn, or passes it on with `null`. */
  decide: (facts: TurnFacts) => TierDecision | null | Promise<TierDecision | null>;
}

export const CLASSIFIER_TIERS = [
  { id: 'tier1_edit_current_board', decide: editCurrentBoard },
  { id: 'tier1_modify_board', decide: modifyMentionedBoard },
  { id: 'tier1_edit_current_doc', decide: editCurrentDocument },
  { id: 'tier1_modify_doc', decide: modifyMentionedDocument },
  { id: 'tier2_agentura_create', decide: createAgenturaItem },
] as const satisfies readonly ClassifierTier[];

export type ClassifierTierId = (typeof CLASSIFIER_TIERS)[number]['id'];
