/**
 * The classifier's tiers in the order they are asked. The first one that
 * returns a decision claims the turn.
 *
 * The order is behaviour: a tier may rely on everything above it having passed.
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
] as const satisfies readonly ClassifierTier[];

export type ClassifierTierId = (typeof CLASSIFIER_TIERS)[number]['id'];
