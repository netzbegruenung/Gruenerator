/**
 * Stream context builder for the chat-graph `stream` endpoint.
 *
 * Owns everything that happens BEFORE Stage 1 (classify): auth + payload
 * validation, notebook resolution, wolke/connect ref filtering, message
 * conversion, thread creation, attachment processing, memory retrieval,
 * state initialization and context enrichment.
 *
 * Returns a discriminated result: `{ done: true }` when the request was
 * already terminated (an SSE error event was sent + the stream closed), or
 * `{ done: false, ctx }` with the fully-populated `StreamContext` the staged
 * pipeline consumes.
 */

import { randomUUID } from 'node:crypto';

import {
  BROWSER_ACTION_TOOL,
  CONFIRM_ACTION_TYPES_APP_1_7_0,
  type chatGraphContract,
  isVisualBlockKind,
  type NotebookSourceRef,
  resolveSharepicSizes,
} from '@gruenerator/contracts';
import { landesverbandRecipeMentions } from '@gruenerator/shared/agents';
import { type UserRole, stripRoleBlock } from '@gruenerator/shared/roles';
import {
  hasMentionTokens,
  parseMentionTokens,
  sanitizeMentionTokens,
} from '@gruenerator/shared/utils';
import { convertToModelMessages } from 'ai';

import { initializeChatState } from '../../../agents/langgraph/ChatGraph/index.js';
import {
  isNotebookImplicitlySearchable,
  isNotebookResolvable,
  isUserNotebookId,
  resolveUserNotebookDocumentIds,
} from '../../../config/notebookCollectionMap.js';
import { acquireThreadRun, type ThreadRunLease } from '../../../services/chat/threadRunLock.js';
import {
  loadFriendChatContext,
  type FriendChatContext,
} from '../../../services/friends/friendChatContext.js';
import { resolveFriendTurn } from '../../../services/friends/friendThread.js';
import { readThreadProjectInstructions } from '../../../services/groups/groupInstructions.js';
import {
  getProjectCollabDocs,
  getProjectCollabDocumentIds,
  type ProjectCollabDoc,
} from '../../../services/groups/projectCollabDocs.js';
import { getProjectFileDocumentIds } from '../../../services/groups/projectFiles.js';
import { readThreadProjectRecipeSettings } from '../../../services/groups/projectLandesverband.js';
import { getProjectNotebookIds } from '../../../services/groups/projectNotebooks.js';
import { getProjectRecipeIds } from '../../../services/groups/projectRecipes.js';
import { getThreadProject } from '../../../services/groups/projectRunContext.js';
import {
  PROJECT_TASK_PROMPT_LIMIT,
  loadProjectTaskBoard,
  type ProjectTaskBoard,
} from '../../../services/groups/projectTaskBoard.js';
import { extractLocaleFromRequest } from '../../../services/localization/index.js';
import {
  loadTurnMemories,
  numberMemories,
  renderMemoryLines,
  type RenderedMemory,
} from '../../../services/memory/index.js';
import { findRole, resolveCustomSystemPrompt } from '../../../services/roles/roleSystemPrompt.js';
import { loadUserRoles } from '../../../services/roles/userRoles.js';
import { profileMayUseSchedulePolls } from '../../../services/schedulePolls/adminOnlyGate.js';
import { mayUseChatbots } from '../../../services/sites/chatbot/botAccess.js';
import { resolveSiteScope } from '../../../services/sites/siteChatScope.js';
import { recordItemUsageSafe } from '../../../services/usage/ItemUsageService.js';
import { gatePandaModelId } from '../../../services/user/pandaEntitlement.js';
import { getProfileService } from '../../../services/user/ProfileService.js';
import { isUserSitesEntitled } from '../../../services/user/sitesEntitlement.js';
import { gateTestModelId } from '../../../services/user/testLaneEntitlement.js';
import {
  applyTierModelChoice,
  reasoningPreferenceOf,
} from '../../../services/user/tierModelChoice.js';
import { NextcloudShareManager } from '../../../utils/integrations/nextcloud/shareManager.js';
import { createLogger } from '../../../utils/logger.js';
import { captureSseError } from '../../../utils/observability/captureSseError.js';
import { productText } from '../../../utils/productText.js';
import { ThreadId, UserId } from '../../../utils/types/branded.js';
import { withTimeout } from '../../../utils/withTimeout.js';
import { meetingToolsEntitled } from '../agents/meetingTools.js';
import { notebookIdFromSteps } from '../agents/notebookSourceTools.js';
import { getPipelineAgent, recipePipelineAgentId } from '../agents/pipelines/index.js';
import { clientCanUseTabularToolFrom } from '../agents/tabelleAuswertenTool.js';

import { priorLookups, priorTurnRetrievalFailed } from './agenticLoop/catalogAssembly.js';
import { isComputerUseEnabled } from './agenticLoop/flags.js';
import { getAtlassianConnections } from './atlassianConnectionContext.js';
import {
  getThreadAttachmentDocumentIds,
  getThreadAttachments,
} from './attachmentPersistenceService.js';
import {
  extractPromotablePasteText,
  isTabularAttachment,
  turnTabularTextsOf,
  processAttachments,
} from './attachmentProcessingService.js';
import { countCloudConnections } from './cloudConnectionContext.js';
import { enrichContext } from './contextEnrichmentService.js';
import { authorizeDocumentScope } from './documentScopeAccess.js';
import { priorTurnEditables } from './editAddressee.js';
import { backfillEmptyUserMessages } from './historyBackfill.js';
import { turnContextWindow } from './laneContextFloor.js';
import { renderTurnMaterial } from './materialItems.js';
import {
  contentToUIParts,
  extractTextContent,
  filterEmptyAssistantMessages,
  sanitizeUIFileParts,
} from './messageHelpers.js';
import { notebookIdsForTurn } from './notebookScopeFromText.js';
import { isPdfTableCsvName } from './pdfTableCsv.js';
import { threadHoldsPrivateContent } from './privateTurn.js';
import { type NotebookSourceCheck, resolveNotebookSources } from './resolveNotebookSources.js';
import { sitesToolsAllowed } from './sitesAccess.js';
import { type createSSEStream, PROGRESS_MESSAGES, sseFail } from './sseHelpers.js';
import { canWriteThread } from './threadAccessService.js';
import {
  type ThreadCloudFiles,
  NO_CLOUD_FILES,
  mergeThreadCloudFiles,
  sameThreadCloudFiles,
} from './threadCloudFiles.js';
import {
  type MentionChip,
  NO_MENTION_REFS,
  isEmptyThreadMentionRefs,
  mentionChipsFor,
  mergeThreadMentionRefs,
  sameThreadMentionRefs,
} from './threadMentionRefs.js';
import {
  NO_NOTEBOOK_SOURCES,
  mergeThreadNotebookSources,
  notebookSourceKey,
  sameThreadNotebookSources,
} from './threadNotebookSources.js';
import {
  getUser,
  getUserMessageTexts,
  createThread,
  createMessage,
  createPendingAssistantMessage,
  deleteEmptyStreamingRows,
  deleteMessagesFrom,
  deleteTrailingAssistant,
  getThreadCloudFiles,
  getThreadMentionRefs,
  getThreadNotebookSources,
  getThreadToolContext,
  isThreadTemporary,
  readThreadToolHistory,
  setThreadCloudFiles,
  setThreadMentionRefs,
  setThreadNotebookSources,
  type ThreadToolHistory,
} from './threadPersistenceService.js';
import { partitionTurnRecipes } from './turnRecipes.js';
import { picksOtherDocumentChat } from './wholeDocument.js';

import type {
  ChatGraphInput,
  ProcessedAttachment,
  ResolvedNotebookSource,
  TurnMaterialItem,
  WolkeFileRef,
} from '../../../agents/langgraph/ChatGraph/types.js';
import type { ServerInferRequest } from '@ts-rest/core';
import type { ModelMessage, UIMessage } from 'ai';
import type { Request } from 'express';

const log = createLogger('chatGraphContractRouter');

// Upper bound for best-effort external context calls (memory, Nextcloud) that
// run before the LLM stream starts — they add to time-to-first-token, so a
// hanging service must not stall the chat. On timeout the turn proceeds
// without that context.
const EXTERNAL_CONTEXT_TIMEOUT_MS = 3_000;

/**
 * Long material pasted straight into the message body — not uploaded as a file —
 * is persisted as a synthetic attachment so later turns get it back through
 * `FRÜHERE DOKUMENTE IN DIESEM GESPRÄCH`.
 *
 * Measured on thread `5b184c40` (13.08.2026, 00:53–00:56): a translate → glossary
 * → mapping-table → proofread chain over one article. The first user message held
 * 10.327 chars and `chat_thread_attachments` had no row for that thread at all, so
 * nothing could be re-injected. Steps 2–4 then built the mapping table out of the
 * translation instead of the source, invented source quotes, and the model even
 * web-searched for the article it had been handed one turn earlier.
 *
 * The web composer already converts pastes ≥600 chars into a real attachment, but
 * only on its own paste path. Text that arrives as plain message content (mobile,
 * API clients, a paste the composer did not intercept) bypassed persistence.
 *
 * Threshold: the base system prompt runs ~3.000 chars, the same yardstick
 * `materialDominatesTurn` uses. Below it a message is an instruction; above it,
 * it is material the user will keep referring to.
 */
export const INLINE_MATERIAL_MIN_CHARS = 3_000;
/** Same name the composer gives an intercepted paste — one concept, one label. */
export const INLINE_MATERIAL_ATTACHMENT_NAME = 'Eingefügter Text.txt';

/**
 * The synthetic attachment for this turn's inline material, or null when there
 * is nothing to carry forward. Skipped when the turn already brought a document
 * (that one IS the material) and on regenerate (the user message is unchanged —
 * a second row would duplicate it).
 *
 * `promoted` lifts the length floor, and only that one. A promoted paste is not
 * "some short message": the composer created it because the paste passed its own
 * bar (≥600 chars, or ≥200 across three lines), and it arrived with an empty
 * textarea, so it is the turn's material by construction. Without this, the
 * paste is dropped from `effectiveAttachments` on promotion and never persisted:
 * `resolveOriginalText` picks it correctly for THIS turn, and the next turn —
 * "bitte korrigieren", no material of its own — carries the previous article
 * back in, because that is the newest row the thread has. Measured 14.08.2026: a
 * 1.339-char source text, one turn of correct behaviour, then the same wrong
 * original as before.
 */
export function inlineMaterialAttachment(
  text: string,
  opts: { regenerate: boolean; hasDocumentAttachment: boolean; promoted?: boolean }
): ProcessAttachmentsResult['processedMeta'][number] | null {
  if (opts.regenerate || opts.hasDocumentAttachment) return null;
  if (!opts.promoted && text.length < INLINE_MATERIAL_MIN_CHARS) return null;
  if (text.trim().length === 0) return null;
  return {
    name: INLINE_MATERIAL_ATTACHMENT_NAME,
    mimeType: 'text/plain',
    sizeBytes: Buffer.byteLength(text, 'utf8'),
    isImage: false,
    extractedText: text,
  };
}

// chat_threads.id is a uuid column. A client may send a local-only sentinel id
// (e.g. "__LOCALID_..." from the lazy-thread-creation runtime, or the sheet /
// deck editor sidebars) for a thread it has not persisted yet — that is not a
// UUID and must never reach the access service's `WHERE id = $1`, or Postgres
// throws 22P02 and the whole turn 500s. Treat any non-UUID id as "no thread
// yet" and mint a fresh one.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type StreamBody = ServerInferRequest<typeof chatGraphContract.stream>['body'];
type SSEStream = ReturnType<typeof createSSEStream>;
type ProcessAttachmentsResult = Awaited<ReturnType<typeof processAttachments>>;

/**
 * Everything Stage 1–4 of the stream pipeline read that is computed before
 * classification. Raw request-body fields stay on `body` and are read directly.
 */
export interface StreamContext {
  requestId: string;
  userId: string;
  notebookIds: string[];
  validMessages: ChatGraphInput['messages'];
  lastUserMessage: ChatGraphInput['messages'][number] | undefined;
  actualThreadId: string | undefined;
  isNewThread: boolean;
  classifyStepId: string;
  imageAttachments: ProcessAttachmentsResult['imageAttachments'];
  processedMeta: ProcessAttachmentsResult['processedMeta'];
  initialState: Awaited<ReturnType<typeof initializeChatState>>;
  memoryContext: string | null;
  memoryRetrieveTimeMs: number;
  memoryEnabled: boolean;
  /** The request's model after the Panda entitlement gate. */
  modelId: StreamBody['modelId'];
  contextWindowTokens: number;
  /** Routing fields derived from durable mention tokens in the last user
   *  message ("@[Label](type:id)") — merged with the legacy body fields. */
  mentionTokenFields: MentionTokenFields;
  /** Last user message text WITH tokens (pre-sanitization) — for regex
   *  heuristics that need the remove-form. */
  lastUserTextRaw: string;
  /** True when this turn's user message IS a paste — the composer's synthetic
   *  paste attachment sent with an empty textarea, promoted above. Read by
   *  `resolveOriginalText`, which otherwise has only length to tell a short
   *  pasted source text from a typed instruction. */
  promptIsPastedText: boolean;
  /** Placeholder assistant row minted before streaming so an aborted/crashed
   *  turn still persists (WP-B). Null when no thread/user message, or when the
   *  placeholder insert failed (the turn then runs as before). */
  pendingAssistantMessageId: string | null;
  /** The thread's tool metadata, read once here for the classifier's artifact
   *  list and handed on so the agentic loop's replay and source rehydration
   *  project the same rows instead of re-reading them. Null on a new thread or
   *  when the read failed — every consumer then reads for itself, as before. */
  threadToolHistory: ThreadToolHistory | null;
  /** Persisted row for the current user turn. Attachments link here so history
   * can render them on the same message after a reload. */
  userMessageId: string | null;
  /** Lock on the thread's one running turn; null on a new thread. The caller
   *  releases it in its `finally`. */
  runLease: ThreadRunLease | null;
}

export type BuildStreamContextResult = { done: true } | { done: false; ctx: StreamContext };

/**
 * Builds the turn context. On `done: false` the caller owns `ctx.runLease` and
 * must release it when the turn ends; on `done: true` or a throw it is already
 * released here.
 */
export async function buildStreamContext(args: {
  req: Request;
  body: StreamBody;
  sse: SSEStream;
  requestId: string;
}): Promise<BuildStreamContextResult> {
  const leaseBox: { lease: ThreadRunLease | null } = { lease: null };
  try {
    const result = await buildStreamContextInner({ ...args, leaseBox });
    if (result.done) {
      await leaseBox.lease?.release();
      return result;
    }
    return { done: false, ctx: { ...result.ctx, runLease: leaseBox.lease } };
  } catch (err) {
    await leaseBox.lease?.release();
    throw err;
  }
}

async function buildStreamContextInner({
  req,
  body,
  sse,
  requestId,
  leaseBox,
}: {
  req: Request;
  body: StreamBody;
  sse: SSEStream;
  requestId: string;
  /** Receives the thread run lease the moment it is taken, so the wrapper can
   *  release it when this function throws or returns `{ done: true }`. */
  leaseBox: { lease: ThreadRunLease | null };
}): Promise<BuildStreamContextResult> {
  const {
    messages: rawClientMessages,
    agentId,
    notebookIds: rawNotebookIds,
    documentChatMode,
    attachmentContext: rawClientAttachmentContext,
    computedResult: rawComputedResult,
    defaultNotebookId: rawDefaultNotebookId,
    docMentionIds: rawDocMentionIds,
    wolkeFiles: rawWolkeFiles,
    connectFiles: rawConnectFiles,
    notebookSourceRefs: rawNotebookSourceRefs,
    currentDocument: rawCurrentDocument,
    currentBoard: rawCurrentBoard,
    currentCanvas: rawCurrentCanvas,
    currentSharepic: rawCurrentSharepic,
    customSystemPrompt: rawCustomSystemPrompt,
    roleRef: rawRoleRef,
    roleName: rawRoleName,
    initialAssistantMessage: rawInitialAssistantMessage,
    activeSkillMention: rawActiveSkillMention,
    ambientSkillMention: rawAmbientSkillMention,
    activeRecipeId: rawActiveRecipeId,
    enabledTools,
    modelId: requestedModelId,
    attachments,
    documentIds: rawDocumentIds,
    textIds: rawTextIds,
    documentChatIds: rawDocumentChatIds,
    boardIds: rawBoardIds,
    sheetIds: rawSheetIds,
    threadId,
    clientTools,
    computerUse: rawComputerUse,
    regenerate: rawRegenerate,
    replaceFromMessageId: rawReplaceFromMessageId,
    webpageUrls: rawWebpageUrls,
    platform: rawPlatform,
    visualBlocks: rawVisualBlocks,
    confirmActions: rawConfirmActions,
    confirmActionList: rawConfirmActionList,
    mcpElicitation: rawMcpElicitation,
    sharepicSizes: rawSharepicSizes,
    temporary: rawTemporary,
    currentSite: rawCurrentSite,
    siteCreate: rawSiteCreate,
  } = body;
  // Voice surfaces send `{ role, content }`; every reader below expects `parts` (#6487).
  const clientMessages = contentToUIParts(rawClientMessages);
  // Which confirm cards this client draws: a card it would drop is refused at
  // `emitToolConfirmAction` instead of being promised to the model.
  sse.setConfirmActionTypes(rawConfirmActions ?? CONFIRM_ACTION_TYPES_APP_1_7_0);
  sse.setConfirmActionList(rawConfirmActionList === true);
  sse.rendersElicitation = rawMcpElicitation === true;
  // `currentCanvas.sharepic` is read with `.catch(null)`: an invalid spec
  // context silently drops the turn to the op path. Say so here, where the
  // raw body is still at hand.
  const rawSharepic = (req.body as { currentCanvas?: { sharepic?: unknown } } | null)?.currentCanvas
    ?.sharepic;
  if (rawSharepic != null && rawCurrentCanvas && rawCurrentCanvas.sharepic == null) {
    log.warn(
      `[StreamContext] currentCanvas.sharepic failed validation — canvas ${rawCurrentCanvas.id} falls back to the op path`
    );
  }

  // Durable mention tokens in the last user message are the routing source of
  // truth; legacy per-request fields (older clients) merge in by union. Ids in
  // tokens are user-typed text — every consumer below keeps its access checks.
  const mentionTokenFields = deriveMentionTokenFields(clientMessages);
  const turnRecipes = partitionTurnRecipes({
    tokenSkillMentions: mentionTokenFields.skillMentions,
    bodySkillMention: rawActiveSkillMention,
    ambientSkillMention: rawAmbientSkillMention,
  });
  const activeSkillMentionForTurn = turnRecipes.textsorte;
  if (turnRecipes.methods.length > 0 || turnRecipes.droppedTextsorten.length > 0) {
    log.info(
      `[Rezept] Wahl textsorte=${turnRecipes.textsorte ?? '-'} methoden=${turnRecipes.methods.join(',') || '-'}` +
        (turnRecipes.droppedTextsorten.length
          ? ` verdraengt=${turnRecipes.droppedTextsorten.join(',')}`
          : '')
    );
  }
  const mergedNotebookIds = unionIds(rawNotebookIds, mentionTokenFields.notebookIds);
  const mergedBoardIds = unionIds(rawBoardIds, mentionTokenFields.boardIds);
  const mergedSheetIds = unionIds(rawSheetIds, mentionTokenFields.sheetIds);
  const mergedDocMentionIds = unionIds(rawDocMentionIds, mentionTokenFields.docMentionIds);

  // === Validate ===
  const user = getUser(req);
  if (!user?.id) {
    sse.send('error', { error: PROGRESS_MESSAGES.unauthorized, code: 'unauthorized' });
    sse.end();
    return { done: true };
  }

  const userId = user.id;
  if ((clientMessages as unknown[]).length === 0) {
    sse.send('error', { error: PROGRESS_MESSAGES.messagesRequired, code: 'invalid_request' });
    sse.end();
    return { done: true };
  }

  // Ohne Auswahl scoped ein im Text genanntes Notebook („im Berlin-Notebook")
  // den Turn wie eine Erwähnung — ab hier derselbe Weg, samt Besitzprüfung.
  const turnNotebookIds = await notebookIdsForTurn({
    explicitIds: mergedNotebookIds,
    defaultNotebookId: rawDefaultNotebookId ?? null,
    userId,
    text: sanitizeMentionTokens(lastUserTextFromClient(clientMessages), 'remove'),
    locale: user.locale ?? null,
  });

  // @notebook mentions are the turn naming a notebook out loud — the one case a
  // merely *hidden* notebook still resolves, so a link or thread shared from
  // another instance keeps working. Only `block` and `enabled: false` say no here.
  const systemNotebookIds = turnNotebookIds.filter(isNotebookResolvable);
  const userNotebookUuids = turnNotebookIds.filter(isUserNotebookId);
  const {
    documentIds: notebookDocumentIds,
    resolvedUserNotebookIds,
    documentNotebookIds: mentionedDocumentNotebookIds,
  } = userNotebookUuids.length > 0
    ? await resolveUserNotebookDocumentIds(userId, userNotebookUuids)
    : { documentIds: [], resolvedUserNotebookIds: [], documentNotebookIds: {} };
  const notebookIds = [...systemNotebookIds, ...resolvedUserNotebookIds];
  // The composer's default pick scopes every following turn without being
  // restated, so it is implicit scoping — unlike the mention above.
  const defaultNotebookId =
    rawDefaultNotebookId && isNotebookImplicitlySearchable(rawDefaultNotebookId)
      ? rawDefaultNotebookId
      : undefined;
  // An agent can bind a user-owned notebook (UUID) as its default knowledge
  // base. Resolve it to document IDs (read-access-checked) so search can scope
  // to it — mirrors the mention path, but as a default rather than explicit.
  const {
    documentIds: defaultNotebookDocumentIds,
    documentNotebookIds: defaultDocumentNotebookIds,
  } =
    rawDefaultNotebookId && !defaultNotebookId && isUserNotebookId(rawDefaultNotebookId)
      ? await resolveUserNotebookDocumentIds(userId, [rawDefaultNotebookId])
      : { documentIds: [], documentNotebookIds: {} };

  // Body document ids scope a search that runs without an owner filter, so they
  // are authorized here, before they reach the graph state.
  const documentScope = await authorizeDocumentScope(userId, [
    ...(rawDocumentIds ?? []),
    ...(rawDocumentChatIds ?? []),
  ]);
  const readableDocumentIds = new Set(documentScope.documentIds);
  const authorizedDocumentIds = (rawDocumentIds ?? []).filter((id) => readableDocumentIds.has(id));
  const authorizedDocumentChatIds = (rawDocumentChatIds ?? []).filter((id) =>
    readableDocumentIds.has(id)
  );

  // The mention wins on overlap, as it wins the search scope.
  const documentNotebookIds = {
    ...documentScope.documentNotebookIds,
    ...defaultDocumentNotebookIds,
    ...mentionedDocumentNotebookIds,
  };

  // Tor für `cloud_files`: der Katalog wird synchron gebaut und kann diese Frage
  // nicht selbst stellen. Gecacht (60 s) und fehlertolerant — ein Ausfall macht
  // aus dem Zähler eine 0, und das Vokabular-Tor trägt den Turn weiter.
  const cloudConnectionCount = await countCloudConnections(userId);
  // Tor für `atlassian`: gleiche Frage, gleicher Zuschnitt. Ein Nango-Ausfall
  // heißt „nicht verbunden" (geloggt), nie ein kaputter Turn.
  const atlassianConnections = await getAtlassianConnections(userId);

  log.info(`[ChatGraph] Processing request for user ${userId}, agent ${agentId ?? 'default'}`);
  if (notebookIds.length > 0) {
    log.info(`[ChatGraph] Notebook scoping: ${notebookIds.join(', ')}`);
  }
  if (resolvedUserNotebookIds.length > 0) {
    log.info(
      `[ChatGraph] User-notebook scoping: ${resolvedUserNotebookIds.length} notebook(s) → ${notebookDocumentIds.length} document(s)`
    );
  }

  // Record usage for "favourites first" ordering (fire-and-forget). Only the
  // explicitly-selected agent is recorded — the default is coalesced later, so
  // recording it here would rank `gruenerator-universal` to the top of every
  // user's list. Both system (slug) and resolved user (UUID) notebooks count.
  if (agentId) {
    recordItemUsageSafe(userId, 'agent', agentId);
  }
  for (const notebookId of new Set([...systemNotebookIds, ...resolvedUserNotebookIds])) {
    recordItemUsageSafe(userId, 'notebook', notebookId);
  }

  // === Convert messages ===
  let modelMessages: ChatGraphInput['messages'];
  const { messages: convertibleMessages, droppedFileParts } = sanitizeUIFileParts(
    clientMessages as UIMessage[]
  );
  if (droppedFileParts > 0) {
    log.info(
      `[ChatGraph] Dropped ${droppedFileParts} url-less file part(s) before conversion — content rides in attachments`
    );
  }
  try {
    modelMessages = (await convertToModelMessages(
      convertibleMessages as UIMessage[]
    )) as ModelMessage[] as ChatGraphInput['messages'];
  } catch (convertError) {
    log.error('[ChatGraph] Error converting messages:', convertError);
    sse.send('error', { error: PROGRESS_MESSAGES.invalidRequest, code: 'invalid_request' });
    sse.end();
    return { done: true };
  }

  if (!modelMessages || !Array.isArray(modelMessages)) {
    sse.send('error', { error: PROGRESS_MESSAGES.invalidRequest, code: 'invalid_request' });
    sse.end();
    return { done: true };
  }

  let validMessages = filterEmptyAssistantMessages(
    modelMessages as ModelMessage[]
  ) as ChatGraphInput['messages'];
  log.info(
    `[ChatGraph] Converted ${(clientMessages as unknown[]).length} → ${validMessages.length} valid messages`
  );

  let lastUserMessage = validMessages.filter((m) => m.role === 'user').pop();

  // === Promote a bare paste to the prompt ===
  // The composer converts a large paste into a synthetic text attachment; sent
  // with an empty textarea, the paste IS the prompt. Left as an attachment it
  // lands in the untrusted-material channel, whose hierarchy rule forbids
  // executing instructions found there — the model then correctly answers "du
  // hast mir keine Aufgabe gestellt" (QA 08/2026). Text pasted into the
  // composer is the user's own input, so with no other prompt text it becomes
  // the user message itself (classifier, title, persistence and prompts all see
  // it); a typed line that only points at it ("schau in das file:") counts as
  // empty. Alongside typed text of its own it stays reference material.
  let effectiveAttachments = attachments as ProcessedAttachment[] | undefined;
  let promptIsPastedText = false;
  if (lastUserMessage) {
    const promotion = extractPromotablePasteText(
      effectiveAttachments,
      extractTextContent(lastUserMessage.content)
    );
    if (promotion) {
      lastUserMessage.content = promotion.pasteText;
      effectiveAttachments = promotion.remaining;
      promptIsPastedText = true;
      log.info(
        '[StreamContext] Pasted text promoted to user prompt (composer text empty or only pointing at it)'
      );
    }
  }

  // === Notebook sources handed over from the reader: this turn's refs ===
  // Checked before the user row is written, so the chip it keeps for a reload
  // carries the title the check resolved. The thread's earlier refs are merged
  // and checked further down, next to the cloud files.
  // @datei picks (`documentIds`) stay in the thread the same way (#4861): each
  // authorized id rides along as a user-document ref, so it is stored, checked
  // again every turn and comes back as a chip after a reload. On the turn of the
  // pick it still goes through `documentIds` (inline text for short documents) —
  // see the `notebookSources` handed to the graph below.
  const pickedNotebookSources: NotebookSourceRef[] = [
    ...(rawNotebookSourceRefs ?? []),
    ...authorizedDocumentIds.map((documentId) => ({
      documentId,
      notebookId: documentScope.documentNotebookIds[documentId] ?? null,
    })),
  ];
  // `null`: the check itself failed — not the same as "no access".
  let pickedNotebookChecks: NotebookSourceCheck[] | null = [];
  if (pickedNotebookSources.length > 0) {
    try {
      pickedNotebookChecks = await withTimeout(
        resolveNotebookSources(pickedNotebookSources, userId),
        EXTERNAL_CONTEXT_TIMEOUT_MS,
        'notebook source check'
      );
    } catch (err) {
      log.warn('[StreamContext] Notebook source check failed (continuing):', err);
      pickedNotebookChecks = null;
    }
  }

  // === @doc / saved-text / @link picks: this turn's refs and chips ===
  // Carried per thread further down (threadMentionRefs.ts). The chips are
  // resolved here, before the user row is written; a typed @doc token already
  // shows inline after a reload, so only picker-attached docs get a chip.
  const pickedMentionRefs = mergeThreadMentionRefs(NO_MENTION_REFS, {
    texts: rawTextIds ?? [],
    docs: mergedDocMentionIds,
    links: rawWebpageUrls ?? [],
  });
  let mentionChips: MentionChip[] = [];
  if (!isEmptyThreadMentionRefs(pickedMentionRefs) && !rawRegenerate) {
    try {
      mentionChips = await mentionChipsFor(userId, {
        ...pickedMentionRefs,
        docs: pickedMentionRefs.docs.filter((id) => !mentionTokenFields.docMentionIds.includes(id)),
      });
    } catch (err) {
      log.warn('[StreamContext] Could not resolve mention chips (continuing):', err);
    }
  }

  // === Create thread if needed ===
  // Normalize null → undefined: contract schema uses .nullish() to accept
  // both, but downstream code is typed for string | undefined.
  let actualThreadId: string | undefined = threadId ?? undefined;
  // A non-UUID id (local sentinel for an unsaved thread) can't be looked up or
  // stored — drop it so the create-thread branch below mints a real one and
  // reports it back via `thread_created`. Logged: a client that persistently
  // sends sentinels (e.g. an aui-internal "__LOCALID_..." leaking through the
  // adapter) creates a new thread on EVERY message, which looks like lost chat
  // history — this line is the observable trace of that failure mode.
  if (actualThreadId && !UUID_RE.test(actualThreadId)) {
    log.warn(`[StreamContext] Dropping non-UUID threadId "${actualThreadId}" — minting new thread`);
    actualThreadId = undefined;
  }
  let isNewThread = false;
  // Placeholder assistant row for turn persistence — minted just below, after
  // the user message is written (so ordering stays user → assistant).
  let pendingAssistantMessageId: string | null = null;
  let userMessageId: string | null = null;

  if (!actualThreadId && lastUserMessage) {
    // Titles are user-visible — never show raw mention tokens.
    const userText = sanitizeMentionTokens(extractTextContent(lastUserMessage.content), 'label');
    const thread = await createThread(
      userId,
      agentId ?? 'gruenerator-universal',
      userText.slice(0, 50) + (userText.length > 50 ? '...' : '') || 'Neue Unterhaltung',
      undefined,
      rawTemporary === true ? { temporary: true } : undefined
    );
    actualThreadId = thread.id;
    isNewThread = true;
    sse.send('thread_created', { threadId: actualThreadId });
  }

  // === Thread access — before ANY read keyed on the client's thread id ===
  // Everything below that reads the thread (history backfill, cloud-file refs,
  // earlier attachments, tool history) trusts `actualThreadId`; it must only
  // ever name a thread this user may write to.
  if (
    actualThreadId &&
    !isNewThread &&
    !(await canWriteThread(ThreadId(actualThreadId), UserId(userId)))
  ) {
    if (!lastUserMessage) {
      // Nothing to persist, so no thread to mint: run the turn thread-less.
      log.warn('[StreamContext] Dropping unwritable threadId on a turn without a user message');
      actualThreadId = undefined;
    } else if (validMessages.length > 1) {
      // The request carries earlier turns, so the person is mid-conversation in
      // a thread that was trashed/expired/unshared. A fresh thread would have
      // none of that history or its attachments, while the browser keeps showing
      // the old conversation — refuse instead of forking silently (#5471).
      // No thread or message row has been written yet (both come further down);
      // only the agent/notebook usage counters above already ran.
      captureSseError({
        code: 'thread-gone-refused',
        message: 'Send to an unwritable thread with prior turns refused',
        level: 'warning',
        extras: { staleThreadId: actualThreadId, userId, agentId },
      });
      sseFail(sse, PROGRESS_MESSAGES.threadGone, { code: 'invalid_request', retryable: false });
      return { done: true };
    } else {
      // The client-supplied threadId is gone or not writable — most often a
      // freshly-created empty thread reaped by the sidebar's auto-cleanup race
      // mid-send, or a stale client id. Recover gracefully by minting a new
      // thread for this user instead of hard-erroring. Safe: a foreign/deleted
      // id is never reused, we always create a fresh user-owned thread.
      //
      // The recovery is invisible to the user, so leave a breadcrumb: without
      // it we lose all signal on how often the reap race still fires (e.g. if
      // the client's 60s protection window proves too short).
      captureSseError({
        code: 'thread-reaped-recovered',
        message: 'Thread not found mid-send; minted a fresh thread to recover',
        level: 'warning',
        extras: { staleThreadId: actualThreadId, userId, agentId },
      });
      const userText = sanitizeMentionTokens(extractTextContent(lastUserMessage.content), 'label');
      // A reaped thread loses its row, so the client's `temporary` is all
      // that is left to carry the „Temporärer Chat" over to the new one. The
      // web sends it on every turn of a temporary thread (from its
      // `isThreadTemporary` cache), not only on the first send.
      const thread = await createThread(
        userId,
        agentId ?? 'gruenerator-universal',
        userText.slice(0, 50) + (userText.length > 50 ? '...' : '') || 'Neue Unterhaltung',
        undefined,
        rawTemporary === true ? { temporary: true } : undefined
      );
      actualThreadId = thread.id;
      isNewThread = true;
      sse.send('thread_created', { threadId: actualThreadId });
    }
  }

  // === One running turn per thread — before any row is written ===
  // Team chats let several members write into one thread; a second send while
  // a turn is answering would interleave two answers. Released by the caller
  // (router `finally`), or by `buildStreamContext` if it never gets that far.
  if (actualThreadId && !isNewThread) {
    const lease = await acquireThreadRun(actualThreadId, userId, `${requestId}:${randomUUID()}`);
    if (!lease) {
      sseFail(sse, PROGRESS_MESSAGES.threadBusy, { code: 'thread_busy', retryable: true });
      return { done: true };
    }
    leaseBox.lease = lease;
  }

  // Earlier user messages can arrive with no text at all (see historyBackfill);
  // the persisted rows still have it. Runs before this turn's own message is
  // written, so the persisted list is exactly the prior history. Only pay for the
  // query when a message is actually empty.
  if (
    actualThreadId &&
    !isNewThread &&
    validMessages.some(
      (m, i) =>
        m.role === 'user' &&
        i < validMessages.length - 1 &&
        extractTextContent(m.content).length === 0
    )
  ) {
    try {
      const filled = backfillEmptyUserMessages(
        validMessages as ModelMessage[],
        await getUserMessageTexts(actualThreadId)
      );
      log.info(`[StreamContext] Restored ${filled} empty user message(s) from the thread`);
    } catch (err) {
      // A turn without its own history is degraded, not broken.
      log.warn('[StreamContext] Could not restore empty user messages (continuing):', err);
    }
  }

  if (actualThreadId && lastUserMessage) {
    // Seed message (Antrag / PM / Social text) — persisted BEFORE the user
    // message so order is seed → user → assistant-reply. New threads only.
    if (
      isNewThread &&
      typeof rawInitialAssistantMessage === 'string' &&
      rawInitialAssistantMessage
    ) {
      await createMessage(
        actualThreadId,
        'assistant',
        rawInitialAssistantMessage,
        { seed: true },
        userId
      );
    }

    // Regenerate / edit-resubmit: replace the last turn instead of appending,
    // so chat_messages stays linear (no duplicate user rows / orphaned replies).
    // Never truncates a brand-new thread (nothing to replace there).
    if (!isNewThread) {
      if (rawReplaceFromMessageId) {
        // Same 22P02 trap the thread id is guarded against above, one field
        // over and unguarded until 13.08.2026: the client sent "Xa4ZTed" — a
        // slug suffix, not a row id — Postgres threw on `WHERE id = $2`, and
        // the exception took the whole turn with it ("Es ist ein interner
        // Fehler aufgetreten"), before a single token was written.
        //
        // A non-UUID id is exactly the case the fallback below already handles:
        // it names no persisted row. Route it there instead of to SQL.
        const removed = UUID_RE.test(rawReplaceFromMessageId)
          ? await deleteMessagesFrom(actualThreadId, rawReplaceFromMessageId, userId)
          : 0;
        // In-session messages carry an AUI id that isn't a persisted row → the
        // delete matches nothing; fall back to dropping the trailing reply.
        const replaced =
          removed === 0 ? await deleteTrailingAssistant(actualThreadId, userId) : removed;
        if (replaced === 'not_author') {
          sseFail(sse, PROGRESS_MESSAGES.notYourMessage, {
            code: 'not_your_message',
            retryable: false,
          });
          return { done: true };
        }
      } else if (rawRegenerate) {
        if ((await deleteTrailingAssistant(actualThreadId, userId)) === 'not_author') {
          sseFail(sse, PROGRESS_MESSAGES.notYourMessage, {
            code: 'not_your_message',
            retryable: false,
          });
          return { done: true };
        }
      }
    }

    // Regenerate keeps the existing (unchanged) user message; re-persisting it
    // would duplicate the row. Edit-resubmit removed it above, so write it fresh.
    if (!rawRegenerate) {
      const userText = extractTextContent(lastUserMessage.content);
      // The reader chip, restored as an attachment by messagesController.
      // Refs that failed the check get no chip; if the check could not run,
      // the chip keeps the ref without a title.
      const notebookSourceChips = pickedNotebookChecks
        ? pickedNotebookChecks.flatMap((c) =>
            c.source ? [{ ref: c.ref, title: c.source.title }] : []
          )
        : pickedNotebookSources.map((ref) => ({ ref, title: null }));
      const userMeta = {
        ...(rawRoleName ? { roleName: rawRoleName } : {}),
        ...(notebookSourceChips.length > 0 ? { notebookSources: notebookSourceChips } : {}),
        ...(mentionChips.length > 0 ? { mentionChips } : {}),
      };
      userMessageId = await createMessage(
        actualThreadId,
        'user',
        userText,
        Object.keys(userMeta).length > 0 ? userMeta : undefined,
        userId
      );
    }

    // Turn persistence: sweep this thread's empty streaming orphans (leftovers
    // from an earlier crash; rows with partial text survive as aborted turns),
    // then mint a fresh placeholder assistant row the stream fills as it runs.
    // Best-effort — a failure here just means the turn runs like it did before.
    try {
      await deleteEmptyStreamingRows(actualThreadId);
      pendingAssistantMessageId = await createPendingAssistantMessage(actualThreadId, userId);
    } catch (err) {
      log.warn('[StreamContext] Failed to create pending assistant row (continuing):', err);
      pendingAssistantMessageId = null;
    }
  }

  // === Cloud files (@wolke / @connect) ===
  // A pick stays in the thread like an upload does (#4112): this turn's picks
  // merge with the thread's earlier ones and every carried file is read again
  // this turn. Only the refs are stored — see threadCloudFiles.ts.
  //
  // @connect refs need no per-ref ownership pre-check: the Nango connection
  // (resolved per-file at retrieval time via ConnectionService.getConnection(
  // userId, provider)) IS the ownership boundary, and a revoked/expired token
  // fails safe to an empty result. Normalize null mimeType → omit so downstream
  // types stay clean.
  const pickedCloudFiles: ThreadCloudFiles = {
    wolke: rawWolkeFiles ?? [],
    connect: (rawConnectFiles ?? []).map((f) => ({
      provider: f.provider,
      fileId: f.fileId,
      name: f.name,
      ...(f.mimeType ? { mimeType: f.mimeType } : {}),
    })),
  };
  let storedCloudFiles = NO_CLOUD_FILES;
  // An unreadable column is not an empty one — writing this turn's picks over
  // it would drop every ref the thread holds. Skip the write for this turn.
  let storedCloudFilesUnknown = false;
  if (actualThreadId && !isNewThread) {
    try {
      storedCloudFiles = await getThreadCloudFiles(actualThreadId, userId);
    } catch (err) {
      storedCloudFilesUnknown = true;
      log.warn('[StreamContext] Could not read thread cloud files (continuing):', err);
    }
  }
  const threadCloudFiles = mergeThreadCloudFiles(storedCloudFiles, pickedCloudFiles);

  // Filter wolkeFiles to refs whose shareLinkId is still owned + active for this user.
  // Stale refs (deleted/deactivated share link) are dropped so the chat still
  // works, but the client is told via a `warning` SSE event since the answer
  // will lack the requested file context. The ownership check is bounded so a
  // slow Nextcloud cannot delay time-to-first-token indefinitely.
  let wolkeFiles: WolkeFileRef[] | undefined = undefined;
  // What the thread keeps: a dropped ref is gone for good (one warning, not one
  // per turn); a failed check proves nothing, so the refs stay for the next turn.
  let keptWolkeFiles = threadCloudFiles.wolke;
  if (threadCloudFiles.wolke.length > 0) {
    try {
      const userShareLinks = await withTimeout(
        NextcloudShareManager.getShareLinks(userId),
        EXTERNAL_CONTEXT_TIMEOUT_MS,
        'wolke share-link check'
      );
      const allowedIds = new Set(userShareLinks.filter((l) => l.is_active).map((l) => l.id));
      const filtered = threadCloudFiles.wolke.filter((f) => allowedIds.has(f.shareLinkId));
      wolkeFiles = filtered.length > 0 ? filtered : undefined;
      keptWolkeFiles = filtered;
      if (filtered.length < threadCloudFiles.wolke.length) {
        const dropped = threadCloudFiles.wolke.length - filtered.length;
        log.warn(`[ChatGraph] Dropped ${dropped} stale wolkeFiles ref(s) for user ${userId}`);
        sse.send('warning', {
          code: 'wolke_refs_dropped',
          message: productText`${dropped} Wolke-Datei(en) nicht mehr verfügbar — Antwort ohne diese Dateien.`,
        });
      }
    } catch (err) {
      log.warn(`[ChatGraph] wolkeFiles ownership check failed; ignoring refs`, err);
      wolkeFiles = undefined;
      sse.send('warning', {
        code: 'wolke_check_failed',
        message: productText(
          'Wolke-Dateien konnten nicht geprüft werden — Antwort ohne diese Dateien.'
        ),
      });
    }
  }
  const connectFiles = threadCloudFiles.connect.length > 0 ? threadCloudFiles.connect : undefined;

  const keptCloudFiles: ThreadCloudFiles = {
    wolke: keptWolkeFiles,
    connect: threadCloudFiles.connect,
  };
  if (
    actualThreadId &&
    !storedCloudFilesUnknown &&
    !sameThreadCloudFiles(storedCloudFiles, keptCloudFiles)
  ) {
    // Fire-and-forget: a lost write costs the next turn its carried files, not this turn.
    setThreadCloudFiles(actualThreadId, userId, keptCloudFiles).catch((err: unknown) =>
      log.warn('[StreamContext] Could not store thread cloud files:', err)
    );
  }

  // === Notebook sources (reader hand-over) ===
  // Carried per thread like the cloud files (threadNotebookSources.ts), and
  // EVERY ref — stored or new — is authorized again with the reader's own
  // rules: a stored ref grants nothing by itself. Dropped refs leave the
  // thread with one warning; a failed check proves nothing, so they stay.
  let storedNotebookSources = NO_NOTEBOOK_SOURCES;
  let storedNotebookSourcesUnknown = false;
  if (actualThreadId && !isNewThread) {
    try {
      storedNotebookSources = await getThreadNotebookSources(actualThreadId, userId);
    } catch (err) {
      storedNotebookSourcesUnknown = true;
      log.warn('[StreamContext] Could not read thread notebook sources (continuing):', err);
    }
  }
  const threadNotebookSources = mergeThreadNotebookSources(
    storedNotebookSources,
    pickedNotebookSources
  );
  let notebookSources: ResolvedNotebookSource[] = [];
  let keptNotebookSources = threadNotebookSources;
  if (threadNotebookSources.length > 0) {
    let checks: NotebookSourceCheck[] | null = null;
    if (pickedNotebookChecks) {
      try {
        const byKey = new Map(pickedNotebookChecks.map((c) => [notebookSourceKey(c.ref), c]));
        const unchecked = threadNotebookSources.filter((r) => !byKey.has(notebookSourceKey(r)));
        const more = await withTimeout(
          resolveNotebookSources(unchecked, userId),
          EXTERNAL_CONTEXT_TIMEOUT_MS,
          'notebook source check'
        );
        for (const c of more) byKey.set(notebookSourceKey(c.ref), c);
        checks = threadNotebookSources.flatMap((r) => {
          const c = byKey.get(notebookSourceKey(r));
          return c ? [c] : [];
        });
      } catch (err) {
        log.warn('[StreamContext] Notebook source check failed (continuing):', err);
      }
    }
    if (checks) {
      notebookSources = checks.flatMap((c) => (c.source ? [c.source] : []));
      keptNotebookSources = checks.filter((c) => c.source).map((c) => c.ref);
      const dropped = threadNotebookSources.length - keptNotebookSources.length;
      if (dropped > 0) {
        log.warn(`[StreamContext] Dropped ${dropped} notebook source ref(s) for user ${userId}`);
        sse.send('warning', {
          code: 'notebook_sources_dropped',
          message: `${dropped} Notebook-Dokument(e) nicht mehr verfügbar — Antwort ohne diese Dokumente.`,
        });
      }
    } else {
      sse.send('warning', {
        code: 'notebook_sources_check_failed',
        message: 'Notebook-Dokumente konnten nicht geprüft werden — Antwort ohne diese Dokumente.',
      });
    }
  }
  if (
    actualThreadId &&
    !storedNotebookSourcesUnknown &&
    !sameThreadNotebookSources(storedNotebookSources, keptNotebookSources)
  ) {
    // Fire-and-forget, per person: a lost write costs the next turn its carried refs.
    setThreadNotebookSources(actualThreadId, userId, keptNotebookSources).catch((err: unknown) =>
      log.warn('[StreamContext] Could not store thread notebook sources:', err)
    );
  }

  // === Dateien des Projekts ===
  // Liegt der Chat in einem Projekt, sind dessen Dateien ein stilles Notebook:
  // alle fertigen Dateien als EIN Dokument-Scope, wie die Dokumente eines
  // Nutzer-Notebooks (`defaultNotebookDocumentIds`). Nach Mitgliedschaft
  // geprüft, nicht am Thread gespeichert (`projectFiles.ts`). Eine @datei- oder
  // @notebook-Wahl des Turns schlägt die Vorgabe (`agentNotebookDocIds`).
  let projectFileDocumentIds: string[] = [];
  let projectId: string | null = null;
  let projectName: string | null = null;
  if (actualThreadId) {
    try {
      let threadProject: { id: string; name: string } | null;
      [threadProject, projectFileDocumentIds] = await withTimeout(
        Promise.all([
          getThreadProject(actualThreadId, userId),
          getProjectFileDocumentIds(actualThreadId, userId),
        ]),
        EXTERNAL_CONTEXT_TIMEOUT_MS,
        'project files'
      );
      projectId = threadProject?.id ?? null;
      projectName = threadProject?.name ?? null;
    } catch (err) {
      log.warn('[StreamContext] Could not load project files (continuing):', err);
    }
  }

  // A chat sent inside a project counts as a use of that project.
  if (projectId) {
    recordItemUsageSafe(userId, 'project', projectId);
  }

  // Indexierte Docs, Tabellen, Boards des Projekts liegen im selben Scope.
  if (actualThreadId) {
    try {
      const collabIds = await withTimeout(
        getProjectCollabDocumentIds(actualThreadId, userId),
        EXTERNAL_CONTEXT_TIMEOUT_MS,
        'project collab docs'
      );
      projectFileDocumentIds = [...new Set([...projectFileDocumentIds, ...collabIds])];
    } catch (err) {
      log.warn('[StreamContext] Could not load project collab doc ids (continuing):', err);
    }
  }

  // === Docs, Tabellen, Boards des Projekts ===
  // Nicht im Prompt: nur eine Titelliste (`projectDocs`); den ganzen Inhalt liest
  // das Modell bei Bedarf mit `read_artifact`, Fundstellen kommen aus der Suche oben.
  let projectDocs: ProjectCollabDoc[] | null = null;
  if (actualThreadId) {
    try {
      projectDocs = await withTimeout(
        getProjectCollabDocs(actualThreadId, userId),
        EXTERNAL_CONTEXT_TIMEOUT_MS,
        'project docs'
      );
    } catch (err) {
      log.warn('[StreamContext] Could not load project docs (continuing):', err);
    }
  }

  // === Aufgaben-Board des Projekts ===
  // Die fälligsten offenen Karten stehen im Prompt; Änderungen laufen über
  // `boards_tasks` (projectTaskBoard.ts).
  let projectTaskBoard: ProjectTaskBoard | null = null;
  if (projectId) {
    try {
      projectTaskBoard = await withTimeout(
        loadProjectTaskBoard(projectId, userId, PROJECT_TASK_PROMPT_LIMIT),
        EXTERNAL_CONTEXT_TIMEOUT_MS,
        'project task board'
      );
    } catch (err) {
      log.warn('[StreamContext] Could not load project task board (continuing):', err);
    }
  }

  // === Notebooks des Projekts ===
  // Ins Projekt geteilte Notebooks sind Vorgabe-Suche jedes Turns, wie die
  // `defaultNotebookIds` eines Agents; gebunden (Tor, Lesezugriff) werden sie
  // in `initializeChatState`, und eine @notebook-Wahl schlägt sie dort.
  let projectNotebookIds: string[] = [];
  if (actualThreadId) {
    try {
      projectNotebookIds = await withTimeout(
        getProjectNotebookIds(actualThreadId, userId),
        EXTERNAL_CONTEXT_TIMEOUT_MS,
        'project notebooks'
      );
    } catch (err) {
      log.warn('[StreamContext] Could not load project notebooks (continuing):', err);
    }
  }

  // === @doc / saved-text / @link picks: carried per thread ===
  // Read again every turn through their own access checks (saved texts and
  // @doc content in enrichContext, links by the crawler), so a stored ref
  // grants nothing by itself. A carried @doc only adds its CONTENT: routing
  // (`docMentionIds` → modify_doc, share_doc) stays with this turn's mentions.
  let storedMentionRefs = NO_MENTION_REFS;
  let storedMentionRefsUnknown = false;
  if (actualThreadId && !isNewThread) {
    try {
      storedMentionRefs = await getThreadMentionRefs(actualThreadId, userId);
    } catch (err) {
      storedMentionRefsUnknown = true;
      log.warn('[StreamContext] Could not read thread mention refs (continuing):', err);
    }
  }
  const threadMentionRefs = mergeThreadMentionRefs(storedMentionRefs, pickedMentionRefs);
  if (
    actualThreadId &&
    !storedMentionRefsUnknown &&
    !sameThreadMentionRefs(storedMentionRefs, threadMentionRefs)
  ) {
    // Fire-and-forget, per person: a lost write costs the next turn its carried refs.
    setThreadMentionRefs(actualThreadId, userId, threadMentionRefs).catch((err: unknown) =>
      log.warn('[StreamContext] Could not store thread mention refs:', err)
    );
  }
  // Carried refs are material, never a route: only this turn's picks steer the
  // classifier. Carried texts and docs land in the referenced-documents
  // section, carried links are crawled only when the turn searches anyway.
  const carriedTextIds = threadMentionRefs.texts.filter((id) => !rawTextIds?.includes(id));
  const turnDocContextIds = unionIds(mergedDocMentionIds, threadMentionRefs.docs);
  const carriedWebpageUrls = threadMentionRefs.links.filter(
    (url) => !rawWebpageUrls?.includes(url)
  );

  // Raw (token-bearing) text is persisted above; everything downstream —
  // classifier, heuristics, memory query, LLM prompts — sees the readable
  // "@Label" form. Tokens never reach a prompt.
  const lastUserTextRaw = lastUserMessage ? extractTextContent(lastUserMessage.content) : '';
  validMessages = validMessages.map(sanitizeMessageMentions);
  lastUserMessage = validMessages.filter((m) => m.role === 'user').pop();

  // Light progress ping so the UI shows "Verstehe Anfrage…" immediately,
  // instead of looking frozen during attachment processing + memory fetch
  // + classification (collectively 1–8s on a cold path).
  const classifyStepId = `classify_${Date.now()}`;
  sse.send('progress_step', {
    stepId: classifyStepId,
    toolName: 'classify',
    title: 'Verstehe Anfrage…',
    status: 'in_progress',
  });

  // === Process attachments ===
  const {
    turnMaterial: derivedTurnMaterial,
    imageAttachments,
    processedMeta,
    pdfFormCandidates,
  } = await processAttachments(effectiveAttachments, requestId);

  // Merge any client-injected context (e.g. docs editor markdown + selection)
  // with what processAttachments derived from uploaded files.
  const clientAttachmentContext =
    (rawClientAttachmentContext as string | null | undefined)?.trim() || undefined;
  const turnMaterial: TurnMaterialItem[] = [
    ...(clientAttachmentContext
      ? [{ kind: 'client' as const, text: clientAttachmentContext }]
      : []),
    ...derivedTurnMaterial,
  ];
  const attachmentContext = renderTurnMaterial(turnMaterial);

  const inlineMaterial = inlineMaterialAttachment(
    lastUserMessage ? extractTextContent(lastUserMessage.content) : '',
    {
      regenerate: !!rawRegenerate,
      hasDocumentAttachment: processedMeta.some((m) => !m.isImage),
      // Nur für Pipeline-Agenten. Ein gewöhnlicher Chat liest die Nachricht im
      // Verlauf ohnehin wieder; er braucht die Zeile nicht — bekäme aber mit ihr
      // für jeden 200-Zeichen-Paste eine Anhang-Zeile, einen Zusammenfassungs-
      // Aufruf im Hintergrund (ab 100 Zeichen) und den eigenen Text ab dann als
      // „FRÜHERE DOKUMENTE" zurück. Die Kette dagegen misst gegen den
      // Ausgangstext und braucht ihn auch im Folge-Turn, der nichts mitbringt.
      // Ein Übertragungs-Rezept auf dem Standard-Agenten zählt mit: der Turn
      // fährt dann dessen Agenten (`initializeChatState`).
      promoted:
        promptIsPastedText &&
        !!getPipelineAgent(recipePipelineAgentId(agentId, activeSkillMentionForTurn) ?? agentId),
    }
  );
  if (inlineMaterial) {
    processedMeta.push(inlineMaterial);
    log.info(
      `[StreamContext] Carrying ${inlineMaterial.extractedText?.length ?? 0}c of inline material forward as a document`
    );
  }

  const docAttachments = effectiveAttachments?.filter((a) => !a.isImage) ?? [];

  const previousAttachments = actualThreadId ? await getThreadAttachments(actualThreadId, 5) : [];

  // Tabular files (this turn or earlier) are bridged into the in-browser pandas
  // interpreter by the composer — flag it so respondNode steers the model to
  // compute over `df` instead of doing unreliable mental math.
  // `processedMeta` too: the CSVs derived from a PDF's tables (#6174) exist only
  // there on the upload turn, not among the raw attachments.
  const hasTabularAttachment =
    docAttachments.some((a) => isTabularAttachment(a.name, a.type)) ||
    processedMeta.some((m) => !m.isImage && isTabularAttachment(m.name, m.mimeType)) ||
    previousAttachments.some((a) => isTabularAttachment(a.name, a.mimeType));
  // Dasselbe ohne die aus PDF-Tabellen gezogenen CSVs: nur eine eigene Datei
  // lässt sich ausfüllen (siehe `hasSheetFile` in ChatGraph/types.ts).
  const isSheetFile = (name: string, mime: string) =>
    isTabularAttachment(name, mime) && !isPdfTableCsvName(name);
  const hasSheetFile =
    docAttachments.some((a) => isSheetFile(a.name, a.type)) ||
    processedMeta.some((m) => !m.isImage && isSheetFile(m.name, m.mimeType)) ||
    previousAttachments.some((a) => isSheetFile(a.name, a.mimeType));

  // Raw bytes of this turn's FILLABLE PDFs, for the PDF form tools — built by
  // attachmentProcessing at the site of its AcroForm probe (#2835), so a
  // non-form PDF never mounts read_pdf_form/fill_pdf_form on its upload turn.
  // Deliberately NOT derived from `docAttachments` here: any pairing against a
  // second list (by name or position) is attackable via name collisions or the
  // client-sent `isImage` flag.
  const pdfFormAttachments = pdfFormCandidates;

  // Extracted text of THIS turn's tables, for the `tabelle_auswerten` codegen.
  // A large table is vectorized (attachmentContext cleared) and its thread row
  // is only written at the end of the turn — with a standing grant the tool
  // runs before either, and the codegen saw no table at all (live 27.10.2026).
  const turnTabularTexts = turnTabularTextsOf(processedMeta);

  // Large prose attachments from earlier turns were embedded into Qdrant — route
  // their document ids through the existing document-chat retrieval fan-out so
  // follow-up questions pull the relevant chunks per query (RAG), instead of the
  // now-skipped full-text injection.
  const embeddedAttachmentDocIds = previousAttachments
    .filter((a) => a.documentId)
    .map((a) => a.documentId as string);
  const mergedDocumentChatIds = [
    ...new Set([...authorizedDocumentChatIds, ...embeddedAttachmentDocIds]),
  ];
  const turnPicksDocumentChat = await picksOtherDocumentChat(
    authorizedDocumentChatIds,
    embeddedAttachmentDocIds,
    () => (actualThreadId ? getThreadAttachmentDocumentIds(actualThreadId) : Promise.resolve([]))
  );

  // === Memory retrieval (explicit user memory) ===
  // Honor the profile switch (profiles.memory_enabled): off means no block in
  // the prompt and no `memory` tool in the catalog (toolCatalog.ts).
  // A „Temporärer Chat" runs exactly as if the switch were off. The column is
  // the truth for an existing thread (the body's `temporary` only counts when
  // the server minted the thread above). A failed read fails closed: a turn
  // without memory is wrong, a temporary chat that learns things is a leak.
  let temporaryThread = isNewThread && rawTemporary === true;
  if (actualThreadId && !isNewThread) {
    try {
      temporaryThread = await isThreadTemporary(actualThreadId);
    } catch (err) {
      log.warn('[StreamContext] Could not read is_temporary — running without memory:', err);
      temporaryThread = true;
    }
  }
  const memoryEnabled = (user.memory_enabled ?? true) && !temporaryThread;
  let memoryContext: string | null = null;
  let memories: RenderedMemory[] = [];
  let memoryRetrieveTimeMs = 0;

  if (lastUserMessage && memoryEnabled) {
    try {
      const memoryStartTime = Date.now();
      const turn = await withTimeout(
        // Projekt-Gedächtnis: only the project the membership-bound scope
        // above resolved — never a project id from the request.
        loadTurnMemories(userId, sanitizeMentionTokens(lastUserTextRaw, 'remove'), {
          groupId: projectId,
        }),
        EXTERNAL_CONTEXT_TIMEOUT_MS,
        'memory lookup'
      );
      memories = numberMemories(turn);
      memoryContext = memories.length > 0 ? renderMemoryLines(memories, projectName) : null;
      memoryRetrieveTimeMs = Date.now() - memoryStartTime;
      if (memories.length > 0) {
        log.info(
          `[${requestId}] Memory: ${turn.anweisungen.length} Anweisungen, ${turn.fakten.length} Fakten im Prompt`
        );
      }
    } catch (memError) {
      log.warn(`[${requestId}] Memory retrieval failed (continuing without):`, memError);
    }
  }

  // === Read user profile instructions ===
  // Nur der selbst geschriebene Teil. Was der Rollen-Wizard früher in dieselbe
  // Spalte geschrieben hat — eine Liste aller verfügbaren Rollen — läuft nicht
  // mehr in jeder Anfrage mit; die Rolle wirkt allein über den Rollen-Chat.
  const userInstructions = stripRoleBlock(user.custom_prompt) || undefined;

  // Anweisungen des Projekts, in dem der Chat liegt — für den Systemprompt.
  // Ein Ausfall kostet nur diese Vorgaben, nicht den Turn.
  const projectInstructions = actualThreadId
    ? await withTimeout(
        readThreadProjectInstructions(actualThreadId, userId),
        EXTERNAL_CONTEXT_TIMEOUT_MS,
        'project instructions'
      ).catch((err: unknown) => {
        log.warn('[StreamContext] Could not load project instructions (continuing):', err);
        return null;
      })
    : null;

  // Ausdrücklicher Landesverband des Projekts — schlägt die aktive Rolle im
  // LV-Rezept-Vorzug — und der Schalter „Nur Projekt-Rezepte verwenden". Ein
  // Ausfall heißt: Rolle entscheidet wie bisher, der Katalog bleibt offen.
  const projectRecipeSettings = actualThreadId
    ? await withTimeout(
        readThreadProjectRecipeSettings(actualThreadId, userId),
        EXTERNAL_CONTEXT_TIMEOUT_MS,
        'project recipe settings'
      ).catch((err: unknown) => {
        log.warn('[StreamContext] Could not load project recipe settings (continuing):', err);
        return null;
      })
    : null;
  const projectLandesverband = projectRecipeSettings?.landesverband ?? null;
  const projectRecipesExclusive = projectRecipeSettings?.recipesExclusive === true;

  // Rezepte des Projekts — der Katalog listet sie als eigenen Block. Ein
  // Projekt mit Landesverband bringt dessen Rezepte von selbst mit, ohne dass
  // jemand sie einzeln teilt (Mentions, siehe `getProjectRecipeIds`).
  const sharedProjectRecipeIds = actualThreadId
    ? await withTimeout(
        getProjectRecipeIds(actualThreadId, userId),
        EXTERNAL_CONTEXT_TIMEOUT_MS,
        'project recipes'
      ).catch((err: unknown) => {
        log.warn('[StreamContext] Could not load project recipes (continuing):', err);
        return [];
      })
    : [];
  const projectRecipeIds = [
    ...new Set([...sharedProjectRecipeIds, ...landesverbandRecipeMentions(projectLandesverband)]),
  ];

  // Leeres Profil (Land noch nicht gewählt) heißt nicht Deutschland: dann
  // entscheidet, was der Client mitschickt (X-User-Locale, Accept-Language).
  // Gilt für den Rollen-Baustein ({{partyName}}) wie für den Graph-Zustand.
  const userLocale = user.locale ?? extractLocaleFromRequest(req);

  // === Rollen-Chat: Systemprompt server-seitig auflösen ===
  // Der Client schickt nur die Referenz. Der Auftrag zur Rolle ist parteiintern
  // und liegt in INTERN_CONTENT_DIR/rollen — er darf den Server nicht verlassen,
  // dieselbe Grenze wie bei den Rezepten. `rawCustomSystemPrompt` bleibt der
  // Weg für frei eingetippte Rollen und für Bestandsdaten, die den Text noch
  // mitschicken.
  let customSystemPrompt = rawCustomSystemPrompt ?? undefined;
  // Katalogrolle mit Baustein (statt frei getippter Persona): das Rezept-
  // Selbstladen im Loop bleibt dann AN — siehe resolveCustomSystemPrompt.
  let roleBausteinActive = false;
  // Die ganze Rollenliste, nicht nur die referenzierte: der Rezept-Katalog
  // leitet daraus die Landesverbands-Zuteilung ab (welche LV-Rezepte sichtbar
  // sind), und die gilt in jedem Turn — auch in einem ohne gewählte Rolle. Den
  // automatischen LV-Vorzug steuert dagegen nur `activeRole`.
  //
  // Ein fehlendes Feld wird zur leeren Liste, nicht zu `null`: anders als das
  // Frontend, das vor der Hydratation ehrlich nichts weiß, hat der Server den
  // Nutzerdatensatz in der Hand. „Kein Eintrag" ist hier eine Antwort — keine
  // Rolle, also keine LV-Rezepte.
  //
  // Gelesen wird aus der Profiltabelle, NICHT aus `user`: das Sitzungsobjekt
  // führt `user_defaults` gar nicht — siehe `services/roles/userRoles.ts`.
  const userRoles: UserRole[] = await loadUserRoles(userId);
  let activeRole: UserRole | null = null;
  if (rawRoleRef) {
    const role = findRole(userRoles, rawRoleRef);
    activeRole = role;
    if (!role) {
      log.warn(
        `[${requestId}] roleRef ${rawRoleRef.ebene}/${rawRoleRef.rolle} findet keine ` +
          'gespeicherte Rolle — der Turn läuft mit dem Basis-Agenten.'
      );
    } else {
      const resolved = resolveCustomSystemPrompt(role, userLocale, rawCustomSystemPrompt);
      customSystemPrompt = resolved.prompt;
      roleBausteinActive = resolved.fromBaustein;
    }
  }

  // === Resolve context window for model-aware budgets ===
  // Gated first: an unentitled Panda request is answered on Ultra, the test
  // lane without the right on Gemma, and the budgets must fit the model that answers.
  // Then the person's model for that tier (Einstellungen → KI-Modelle).
  const modelId = await applyTierModelChoice(
    await gateTestModelId(await gatePandaModelId(requestedModelId, userId), userId),
    userId
  );
  const contextWindowTokens = turnContextWindow(modelId);

  // === Initialize state ===
  // A friend thread runs as its friend (Grünerator Friends), whatever agent the
  // client has selected; nobody else gets a friend agent.
  const { friend, agentId: turnAgentId } = await resolveFriendTurn({
    threadId: actualThreadId && !isNewThread ? actualThreadId : null,
    requestedAgentId: agentId ?? null,
    user: { id: userId, email: user.email },
  });
  const friendContext: FriendChatContext | null = friend
    ? await loadFriendChatContext(userId, friend.id)
    : null;
  const initialState = await initializeChatState({
    messages: validMessages,
    threadId: actualThreadId,
    agentId: turnAgentId ?? 'gruenerator-universal',
    userId,
    enabledTools: enabledTools ?? {
      search: true,
      web: true,
      person: true,
      examples: true,
      research: true,
      image: true,
      image_edit: true,
      memory: true,
    },
    attachmentContext: attachmentContext ?? undefined,
    turnMaterial,
    imageAttachments: imageAttachments.length > 0 ? imageAttachments : undefined,
    threadAttachments: previousAttachments.length > 0 ? previousAttachments : undefined,
    hasTabularAttachment,
    hasSheetFile,
    ...(pdfFormAttachments.length > 0 && { pdfFormAttachments }),
    ...(turnTabularTexts.length > 0 && { turnTabularTexts }),
    clientCanRunPython: clientTools?.includes('run_python') ?? false,
    clientCanUseTabularTool: clientCanUseTabularToolFrom(clientTools),
    clientCanRenderSharepic: clientTools?.includes('render_sharepic') ?? false,
    computerUse:
      clientTools?.includes(BROWSER_ACTION_TOOL) && isComputerUseEnabled()
        ? (rawComputerUse ?? undefined)
        : undefined,
    computedResult: rawComputedResult ?? undefined,
    notebookIds: notebookIds.length > 0 ? notebookIds : undefined,
    notebookDocumentIds: notebookDocumentIds.length > 0 ? notebookDocumentIds : undefined,
    defaultNotebookId,
    projectNotebookIds: projectNotebookIds.length > 0 ? projectNotebookIds : undefined,
    defaultNotebookDocumentIds:
      defaultNotebookDocumentIds.length > 0 || projectFileDocumentIds.length > 0
        ? [...new Set([...defaultNotebookDocumentIds, ...projectFileDocumentIds])]
        : undefined,
    documentNotebookIds:
      Object.keys(documentNotebookIds).length > 0 ? documentNotebookIds : undefined,
    documentIds: authorizedDocumentIds.length ? authorizedDocumentIds : undefined,
    documentChatIds: mergedDocumentChatIds.length
      ? mergedDocumentChatIds
      : docAttachments.length > 0 || documentChatMode
        ? []
        : undefined,
    boardIds: mergedBoardIds.length ? mergedBoardIds : undefined,
    sheetIds: mergedSheetIds.length ? mergedSheetIds : undefined,
    wolkeFiles,
    cloudConnectionCount,
    atlassianConnections,
    connectFiles,
    // Picked this turn they force the search route; carried, they are material.
    cloudFilesCarriedOnly: pickedCloudFiles.wolke.length + pickedCloudFiles.connect.length === 0,
    // This turn's @datei picks already travel as `documentIds`; listed twice
    // they would be summarised twice.
    notebookSources: notebookSources.filter(
      (s) => s.kind !== 'user' || !authorizedDocumentIds.includes(s.documentId)
    ),
    // Picked this turn they force the search route; carried, they are material.
    notebookSourcesCarriedOnly: (rawNotebookSourceRefs?.length ?? 0) === 0,
    attachedWebpageUrls: rawWebpageUrls?.length ? rawWebpageUrls : undefined,
    carriedWebpageUrls,
    // When the docs editor sends a currentDocument, also surface its id as a
    // doc-mention so the existing modify_doc / summary intent paths activate
    // (they key off `hasDocMentions`). Explicit @doc mentions always take
    // precedence — we only fall back to currentDocument.id otherwise.
    docMentionIds: mergedDocMentionIds.length
      ? mergedDocMentionIds
      : rawCurrentDocument?.id
        ? [rawCurrentDocument.id]
        : undefined,
    currentDocument: rawCurrentDocument
      ? {
          id: rawCurrentDocument.id,
          title: rawCurrentDocument.title ?? null,
          markdown: rawCurrentDocument.markdown,
          selectionText: rawCurrentDocument.selectionText ?? null,
        }
      : undefined,
    // Live board of the boards-editor sidebar. Without it the graph state has
    // no board, so the classifier's edit_current_board fast-path never fires and
    // the loop's `edit_document` tool aborts with "Es ist kein Board geöffnet" —
    // the router only ever read `currentBoard` off the raw body.
    currentBoard: rawCurrentBoard ?? undefined,
    // Live canvas of the sharepic studio sidebar. Same reason as currentBoard:
    // without it the graph state has no canvas, so the loop's `edit_document`
    // tool aborts with "Es ist kein Sharepic geöffnet" and the model never sees
    // the sharepic text (it rides `currentCanvas.text`, not currentDocument).
    currentCanvas: rawCurrentCanvas ?? undefined,
    currentSharepic: rawCurrentSharepic ?? undefined,
    sharepicVorlageId: mentionTokenFields.sharepicVorlageId ?? undefined,
    userLocale,
    clientPlatform: rawPlatform ?? 'web',
    visualBlocks: (rawVisualBlocks ?? []).filter(isVisualBlockKind),
    sharepicSizes: resolveSharepicSizes(rawSharepicSizes),
    customSystemPrompt,
    roleBausteinActive,
    userRoles,
    activeRole,
    // Token first, body second — same precedence as every other mention field:
    // the durable `skill:`-token names what THIS message ordered, the body
    // field is the store's ambient choice (and the only carrier old clients
    // have, so it stays honored).
    //
    // Aufgeteilt nach Rolle (`partitionTurnRecipes`): eine Textsorte belegt den
    // exklusiven Platz, Methoden-Rezepte (Bundestag-Recherche, Rechtsstand)
    // stapeln sich daneben.
    activeSkillMention: activeSkillMentionForTurn ?? undefined,
    // „Nachdenken“ aus dem Modellwähler bzw. Einstellungen → KI-Modelle.
    reasoningPreference: await reasoningPreferenceOf(userId, modelId),
    methodSkillMentions: turnRecipes.methods,
    // Die Zeilen-id der gewählten Textform. Kein Token-Gegenstück: Mention-Tokens
    // nennen die Mention, die id kommt nur aus dem Body — und schlägt sie im
    // Nachschlag, weil eine Umbenennung die Zeile sonst still austauschte.
    // Genau deshalb weicht sie einem Textsorten-Token: siehe `activeRecipeIdForTurn`.
    // Ein Methoden-Token lässt sie stehen — es wählt keine Form.
    activeRecipeId:
      activeRecipeIdForTurn(
        turnRecipes.textsorteFromToken ? turnRecipes.textsorte : null,
        rawActiveRecipeId
      ) ?? undefined,
    userInstructions,
    projectInstructions,
    projectDocs,
    projectTaskBoard,
    friendContext,
    project: projectId
      ? {
          id: projectId,
          documentIds: projectFileDocumentIds,
          ...(projectName ? { name: projectName } : {}),
        }
      : null,
    ...(projectRecipeIds.length > 0 && { projectRecipeIds }),
    ...(projectLandesverband && { projectLandesverband }),
    ...(projectRecipesExclusive && { projectRecipesExclusive }),
    contextWindowTokens,
  });

  log.info(`[ChatGraph] User ${userId} locale: ${userLocale}`);

  initialState.agentConfig.userId = userId;
  // Unreadable counts as private: better an empty trace than a leaked calendar.
  if (actualThreadId && !isNewThread) {
    initialState.privateContent = await threadHoldsPrivateContent(actualThreadId).catch(
      (err: unknown) => {
        log.warn('[StreamContext] Private-content check failed — tracing without content:', err);
        return true;
      }
    );
  }
  // Thread tool memory for the classifier: which tool family the previous
  // substantive turn used ("@tally" is stripped from message text on send, so
  // this is the only carrier a vague follow-up has). Non-fatal on failure.
  let threadToolHistory: ThreadToolHistory | null = null;
  if (actualThreadId && !isNewThread) {
    // The single slot and the full list, in one round trip. The list is what a
    // follow-up gets matched against when the thread holds several artifacts —
    // the slot only ever remembers the newest one.
    const [toolContext, history] = await Promise.all([
      getThreadToolContext(actualThreadId).catch(() => null),
      // Eine verlorene Artefakt-Liste heisst „Thread ohne Gedächtnis": der Turn
      // läuft mit dem heutigen Verhalten weiter, statt an einer Komfortfunktion
      // zu scheitern — dieselbe Abwägung wie in der Zeile darüber.
      // swallow-ok: best-effort Thread-Gedächtnis, Fallback ist das Ist-Verhalten
      readThreadToolHistory(actualThreadId).catch(() => null),
    ]);
    initialState.lastToolContext = toolContext;
    initialState.threadArtifacts = history?.artifacts() ?? [];
    initialState.threadNotebookId = notebookIdFromSteps(history?.toolSteps() ?? []);
    initialState.threadLookups = priorLookups(history?.toolSteps() ?? []);
    const lastTurnSteps = history?.lastTurnToolSteps() ?? [];
    initialState.lastTurnNotebookId = notebookIdFromSteps(lastTurnSteps);
    initialState.lastTurnRetrievalFailed = priorTurnRetrievalFailed(lastTurnSteps);
    initialState.lastTurnEditables = priorTurnEditables(
      history?.lastTurnArtifacts() ?? [],
      lastTurnSteps,
      history?.lastTurnIntent() ?? null
    );
    initialState.lastTurnOffer = history?.lastTurnOffer() ?? null;
    const pendingStep = [...lastTurnSteps]
      .reverse()
      .find((s) => (s.result as Record<string, unknown> | undefined)?.needsConfirmation === true);
    initialState.lastTurnPendingConfirm = pendingStep != null;
    const pendingResult = (pendingStep?.result ?? {}) as Record<string, unknown>;
    initialState.lastTurnPendingEdit = pendingStep
      ? {
          toolName: pendingStep.toolName,
          args: {
            ...((pendingStep.args ?? {}) as Record<string, unknown>),
            // The replacements the question showed (edit_document_text).
            ...(Array.isArray(pendingResult.ersetzungen) && {
              ersetzungen: pendingResult.ersetzungen,
            }),
          },
        }
      : null;
    // Weitergereicht statt verworfen: der agentische Loop las bis hierher
    // dieselben Zeilen ein zweites und drittes Mal (Tool-Replay und
    // Quellen-Rehydrierung). Bleibt es null, weil der Lesevorgang scheiterte,
    // liest der Loop selbst — der Ausfall bleibt so eng wie zuvor.
    threadToolHistory = history;
  }
  initialState.memoryEnabled = memoryEnabled;
  if (temporaryThread) initialState.temporaryChat = true;
  initialState.scheduledTasksEnabled = user.scheduled_tasks_enabled ?? false;
  initialState.schedulePollsEntitled = await getProfileService()
    .getProfileById(user.id)
    .then(profileMayUseSchedulePolls, () => false);
  [initialState.calendarEntitled, initialState.meetingsEntitled] = await Promise.all([
    meetingToolsEntitled('kalender', user.id, actualThreadId ?? null),
    meetingToolsEntitled('meetings', user.id, actualThreadId ?? null),
  ]);
  // Fresh from the database like the REST gate, not from the session snapshot. The app only in
  // its site creator: it has no site editor to open a draft in (`sitesToolsAllowed`).
  if (sitesToolsAllowed(initialState.clientPlatform, rawSiteCreate)) {
    initialState.sitesEntitled = await isUserSitesEntitled(user.id).catch(() => false);
    if (initialState.sitesEntitled) {
      initialState.chatbotsEntitled = await mayUseChatbots(user.id).catch(() => false);
    }
    // KI-Seitenleiste: the Website open in the editor, after the editor-role check.
    if (initialState.sitesEntitled && rawCurrentSite) {
      initialState.siteScope = await resolveSiteScope(user.id, rawCurrentSite).catch(
        (err: unknown) => {
          log.warn('[StreamContext] Could not bind the turn to its website (continuing):', err);
          return null;
        }
      );
    }
    // The site creator: a thread without a site yet. An open site wins.
    if (initialState.sitesEntitled && rawSiteCreate === true && !initialState.siteScope) {
      initialState.siteCreate = true;
    }
  }
  if (memoryContext) {
    initialState.memoryContext = memoryContext;
    initialState.memories = memories;
    initialState.memoryRetrieveTimeMs = memoryRetrieveTimeMs;

    // Event shape is frozen (shipped mobile binaries read it); `isPersona`
    // stays as a constant false, `category` now carries the memory kind.
    sse.send('memory_context', {
      memoryCount: memories.length,
      memories: memories.map((m) => ({ content: m.text, category: m.kind })),
      isPersona: false,
    });
  }

  // === Enrich context (documents, boards, mentions, vectorization) ===
  await enrichContext({
    initialState,
    userId,
    ...(authorizedDocumentIds.length > 0 && { rawDocumentIds: authorizedDocumentIds }),
    ...(rawTextIds != null && { rawTextIds }),
    ...(carriedTextIds.length > 0 && { carriedTextIds }),
    ...(mergedBoardIds.length > 0 && { rawBoardIds: mergedBoardIds }),
    ...(mergedSheetIds.length > 0 && { rawSheetIds: mergedSheetIds }),
    ...(turnDocContextIds.length > 0 && { rawDocMentionIds: turnDocContextIds }),
    docAttachments,
    processedMeta,
    contextWindowTokens,
    turnPicksDocumentChat,
    sse,
  });

  return {
    done: false,
    ctx: {
      runLease: null,
      requestId,
      userId,
      notebookIds,
      validMessages,
      lastUserMessage,
      actualThreadId,
      isNewThread,
      classifyStepId,
      imageAttachments,
      processedMeta,
      initialState,
      memoryContext,
      memoryRetrieveTimeMs,
      memoryEnabled,
      modelId,
      contextWindowTokens,
      mentionTokenFields,
      lastUserTextRaw,
      promptIsPastedText,
      pendingAssistantMessageId,
      threadToolHistory,
      userMessageId,
    },
  };
}

// ── Durable mention tokens ───────────────────────────────────────────────────

export interface MentionTokenFields {
  forcedTools: string[];
  notebookIds: string[];
  boardIds: string[];
  sheetIds: string[];
  docMentionIds: string[];
  /** Alle `skill:`-Token in Textreihenfolge — `partitionTurnRecipes` teilt sie
   *  nach Rolle auf (Textsorte: letzter gewinnt; Methoden stapeln sich). */
  skillMentions: string[];
  /** Sharepic-Vorlage aus einem `vorlage:`-Token — ein Sharepic, eine Vorlage: erster gewinnt. */
  sharepicVorlageId: string | null;
}

/**
 * Welche Rezept-ZEILE der Turn pinnt.
 *
 * Die id kommt ausschliesslich aus dem Body und ist damit die AMBIENTE Wahl des
 * Stores; ein `skill:`-Token steht dagegen IN der Nachricht und sagt, was
 * genau diese Nachricht bestellt hat. Beides nebeneinander stehen zu lassen
 * ginge schief, weil die id die Mention im Nachschlag schlägt: beim
 * Erneut-Senden einer bearbeiteten, bereits getokenten Nachricht gewänne so das
 * ambiente Rezept gegen das getippte. Trägt die Nachricht ein Token, fällt die
 * id also weg — das Token nennt die Mention, und die entscheidet.
 */
export function activeRecipeIdForTurn(
  tokenSkillMention: string | null,
  bodyRecipeId: string | null | undefined
): string | null {
  return tokenSkillMention ? null : (bodyRecipeId ?? null);
}

function unionIds(a: string[] | null | undefined, b: string[]): string[] {
  return [...new Set([...(a ?? []), ...b])];
}

function lastUserTextFromClient(clientMessages: unknown): string {
  if (!Array.isArray(clientMessages)) return '';
  for (let i = clientMessages.length - 1; i >= 0; i--) {
    const m = clientMessages[i] as {
      role?: string;
      parts?: Array<{ type?: string; text?: string }>;
      content?: unknown;
    };
    if (m?.role !== 'user') continue;
    if (Array.isArray(m.parts)) {
      return m.parts
        .filter((part) => part?.type === 'text' && typeof part.text === 'string')
        .map((part) => part.text)
        .join(' ');
    }
    return typeof m.content === 'string' ? m.content : '';
  }
  return '';
}

/**
 * Inverse of the client-side token mapping (mentionParser.mentionTokenFor):
 * derive the routing fields from durable tokens in the last user message.
 * `agent` tokens are skipped — the effective agent still travels via the body
 * (store-selected agent must win, and agent resolution is validated elsewhere).
 * `skill` tokens carry the chosen Rezept's MENTION; deriving it here is what
 * keeps the recipe alive on edit-resubmit, where the client parser skips
 * already-tokenized text and the body field has nothing to fall back on.
 */
function deriveMentionTokenFields(clientMessages: unknown): MentionTokenFields {
  const fields: MentionTokenFields = {
    forcedTools: [],
    notebookIds: [],
    boardIds: [],
    sheetIds: [],
    docMentionIds: [],
    skillMentions: [],
    sharepicVorlageId: null,
  };
  for (const token of parseMentionTokens(lastUserTextFromClient(clientMessages))) {
    switch (token.type) {
      case 'tool':
        fields.forcedTools.push(token.id);
        break;
      case 'mcp':
        fields.forcedTools.push(`mcp:${token.id}`);
        break;
      case 'notebook':
        fields.notebookIds.push(token.id);
        break;
      case 'board':
        fields.boardIds.push(token.id);
        break;
      case 'sheet':
        fields.sheetIds.push(token.id);
        break;
      case 'doc':
        fields.docMentionIds.push(token.id);
        break;
      case 'agent':
        // Deliberately not derived — the body agentId stays authoritative.
        break;
      case 'skill':
        fields.skillMentions.push(token.id);
        break;
      case 'vorlage':
        // Eine Vorlage zu wählen heißt, ein Sharepic zu bestellen — derselbe
        // Pin wie `@sharepic`, die Vorlage selbst löst der Sharepic-Pfad auf.
        fields.sharepicVorlageId ??= token.id;
        if (!fields.forcedTools.includes('sharepic')) fields.forcedTools.push('sharepic');
        break;
      default: {
        const unhandled: never = token.type;
        void unhandled;
      }
    }
  }
  return fields;
}

/** Token → "@Label" on every text part; non-text parts stay untouched. */
function sanitizeMessageMentions<T extends { role: string; content: unknown }>(message: T): T {
  const { content } = message;
  // Token-free messages (the overwhelming majority) pass through by reference —
  // no per-request reallocation of the whole history.
  if (typeof content === 'string') {
    return hasMentionTokens(content)
      ? { ...message, content: sanitizeMentionTokens(content, 'label') }
      : message;
  }
  if (Array.isArray(content)) {
    const parts = content as Array<Record<string, unknown>>;
    const needsSanitize = parts.some(
      (part) =>
        part && part.type === 'text' && typeof part.text === 'string' && hasMentionTokens(part.text)
    );
    if (!needsSanitize) return message;
    return {
      ...message,
      content: parts.map((part) =>
        part && part.type === 'text' && typeof part.text === 'string'
          ? { ...part, text: sanitizeMentionTokens(part.text, 'label') }
          : part
      ),
    };
  }
  return message;
}
