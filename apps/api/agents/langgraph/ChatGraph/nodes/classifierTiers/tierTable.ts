/**
 * The classifier's tiers in the order they are asked. The first one that
 * returns a decision claims the turn.
 *
 * The order is behaviour: a tier may rely on everything above it having passed.
 *
 * Every tier is deterministic or answers ONE closed question; there is no tier
 * that re-derives the tool catalogue:
 *   Tier 1/2:   Mutation and context intents (open surfaces, @-mentions, files)
 *   Tier 2.7:   Follow-up on one of the thread's artifacts
 *   Tier 2.9x:  Docs help; "Grafik" disambiguation; orders to an existing artifact
 *   Tier 3:     Heuristic rule table (high confidence decides outright)
 *   Tier 3.4:   Gated specials (chat recall, recurring order, own notebooks)
 *   Tier 3.5:   Loop demotion — the DEFAULT for anything retrieval-shaped
 *   Tier 3.8:   Small resolver, one question (generation)
 *   Residual:   The rule table's own verdict, named for what it is. Not in the
 *               table: it always answers, so it can only come last.
 */

import {
  callNamedConnector,
  followBundestagAgent,
  followSharepicAgent,
  groundInExamples,
  writeSocialPost,
} from './agentTiers.js';
import {
  answerWithBoard,
  answerWithDocument,
  readAttachedImage,
  workOnAttachment,
} from './contextFallbackTiers.js';
import {
  applyRuleTable,
  askOwnNotebooks,
  classifyShortMessage,
  createRecurringOrder,
  demoteToLoop,
  recallChat,
  resolveGeneration,
} from './heuristicTiers.js';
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
import { askSelectedNotebook, askThreadNotebook } from './notebookTiers.js';
import { answerDocsHelp, askWhichGraphic, orderExistingArtifact } from './preHeuristicTiers.js';
import {
  acceptArtifactQuestion,
  acceptOffer,
  continueNotebookTurn,
  retryFailedToolTurn,
} from './previousTurnTiers.js';
import {
  continueConnectorTask,
  editThreadDocument,
  editThreadImage,
  editThreadSharepic,
  editThreadSheet,
} from './threadArtifactTiers.js';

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
  { id: 'tier2_selected_notebook', decide: askSelectedNotebook },
  { id: 'tier2_thread_notebook_tool_ask', decide: askThreadNotebook },
  { id: 'tier2_offer_accept', decide: acceptOffer },
  { id: 'tier2_artifact_question_accept', decide: acceptArtifactQuestion },
  { id: 'tier2_notebook_turn_followup', decide: continueNotebookTurn },
  { id: 'tier2_failed_tool_turn_followup', decide: retryFailedToolTurn },
  { id: 'tier2_attachment', decide: workOnAttachment },
  { id: 'tier2_image_attachment', decide: readAttachedImage },
  { id: 'tier2_board_mention', decide: answerWithBoard },
  { id: 'tier2_doc_mention', decide: answerWithDocument },
  { id: 'tier2_examples_agent', decide: groundInExamples },
  { id: 'tier2_sharepic_agent', decide: followSharepicAgent },
  { id: 'tier2_bundestag_agent', decide: followBundestagAgent },
  { id: 'tier2_named_connector', decide: callNamedConnector },
  { id: 'tier2_social_post', decide: writeSocialPost },
  { id: 'tier2.7_document', decide: editThreadDocument },
  { id: 'tier2.7_sheet', decide: editThreadSheet },
  { id: 'tier2.7_image', decide: editThreadImage },
  { id: 'tier2.7_sharepic', decide: editThreadSharepic },
  { id: 'tier2.7_connector', decide: continueConnectorTask },
  { id: 'tier2.9_docs_help', decide: answerDocsHelp },
  { id: 'tier2.95_ambiguous_graphic', decide: askWhichGraphic },
  { id: 'tier2.97_existing_artifact_order', decide: orderExistingArtifact },
  { id: 'tier3_short_message', decide: classifyShortMessage },
  { id: 'tier3_heuristic', decide: applyRuleTable },
  { id: 'tier3.4_chat_recall', decide: recallChat },
  { id: 'tier3.4_recurring_order', decide: createRecurringOrder },
  { id: 'tier3.4_own_notebook', decide: askOwnNotebooks },
  { id: 'tier3.5_loop_demotion', decide: demoteToLoop },
  { id: 'tier3.8_generation_scope', decide: resolveGeneration },
] as const satisfies readonly ClassifierTier[];

export type ClassifierTierId = (typeof CLASSIFIER_TIERS)[number]['id'];
