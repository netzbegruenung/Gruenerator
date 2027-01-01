/**
 * The classifier's tiers in the order they are asked. The first one that
 * returns a decision claims the turn.
 *
 * The order is behaviour: a tier may rely on everything above it having passed.
 */

import {
  createFromMaterial,
  editImage,
  readChatDocuments,
  readConnectFiles,
  readMentionedDocuments,
  readNotebookSources,
  readWolkeFiles,
  summarizeMaterial,
} from './materialTiers.js';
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
  { id: 'tier2_summary', decide: summarizeMaterial },
  { id: 'tier2_material_create_order', decide: createFromMaterial },
  { id: 'tier2_document_chat', decide: readChatDocuments },
  { id: 'tier2_image_edit', decide: editImage },
  { id: 'tier2_documents', decide: readMentionedDocuments },
  { id: 'tier2_wolke', decide: readWolkeFiles },
  { id: 'tier2_connect', decide: readConnectFiles },
  { id: 'tier2_notebook_source', decide: readNotebookSources },
] as const satisfies readonly ClassifierTier[];

export type ClassifierTierId = (typeof CLASSIFIER_TIERS)[number]['id'];
