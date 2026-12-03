/**
 * Stage 4: persist the turn, emit the approvals it needs, close the stream.
 *
 * A save_as_doc document is generated first (it belongs to the persisted
 * turn); the persist write is then kicked off before the confirm step but
 * awaited only after `done` — the client already has the full response, so a
 * slow Postgres write must not delay it. `persistAssistantResponse` catches
 * its own errors; the outcome decides which warning (if any) still reaches the
 * client before `sse.end()`.
 */

import { toWireChanges, type AppliedChange } from '../../../services/memory/memoryReview.js';
import { createLogger } from '../../../utils/logger.js';
import { emitConfirmAction } from '../services/confirmActionService.js';
import { buildCreateTurnContext } from '../services/createTurn.js';
import { contributeDocumentToOpenTurn } from '../services/intentExecutionService.js';
import { extractTextContent } from '../services/messageHelpers.js';
import { persistAssistantResponse } from '../services/postResponseService.js';
import { sendChatWarning, type SSEWriter } from '../services/sseHelpers.js';
import { discardPendingAssistantIfEmpty } from '../services/threadPersistenceService.js';

import {
  applyMemoryReviewLate,
  applyMemoryReviewNow,
  settleMemoryChanges,
  withinEarlyLimit,
  type MemoryReviewRun,
} from './memoryReviewStage.js';
import { type CleanupPending, type StreamBody, type StreamHandlerResult } from './types.js';

import type { ChatGraphState, CreatedDocument } from '../../../agents/langgraph/ChatGraph/types.js';
import type { PersistedStep } from '../services/agenticLoop/types.js';
import type { StreamContext } from '../services/streamContext.js';
import type { ModelMessage } from 'ai';
import type { Request } from 'express';

const log = createLogger('chatGraphContractRouter');

/** The persist call is the contract for the turn's artifact fields — derive
 *  them from it rather than re-declaring shapes that must match. */
type PersistParams = Parameters<typeof persistAssistantResponse>[0];

export interface PersistStageParams {
  sse: SSEWriter;
  req: Request;
  finalState: ChatGraphState;
  classifiedState: ChatGraphState;
  cleanupPending: CleanupPending;
  fullText: string;
  actualThreadId: string | undefined;
  userId: string;
  requestId: string;
  validMessages: StreamContext['validMessages'];
  lastUserMessage: StreamContext['lastUserMessage'];
  processedMeta: StreamContext['processedMeta'];
  isNewThread: boolean;
  memoryRetrieveTimeMs: number;
  generatedImage: PersistParams['generatedImage'];
  sharepicVariants: PersistParams['sharepicVariants'];
  createdDocument: CreatedDocument | null;
  createdBoard: ChatGraphState['createdBoard'];
  agenticSteps: PersistedStep[] | undefined;
  /** Handed to the client in `done` so its feedback buttons can score the
   *  turn. Undefined when Langfuse is off or the turn skipped the LLM. */
  langfuseTraceId: string | undefined;
  pendingId: string | null;
  userMessageId: string | null;
  agentId: StreamBody['agentId'];
  rawDocMentionIds: StreamBody['docMentionIds'];
  rawBoardIds: StreamBody['boardIds'];
  /** Nur in einer Fortsetzung gesetzt — siehe `PersistParams.resolvedPause`. */
  resolvedPause?: PersistParams['resolvedPause'];
  /** „Von selbst merken", started by the stream handler; null/absent = off
   *  (and always absent in a resume). Written only here — memoryReviewStage.ts. */
  memoryReviewRun?: MemoryReviewRun | null;
}

export async function runPersistStage({
  sse,
  req,
  finalState,
  classifiedState,
  cleanupPending,
  fullText,
  actualThreadId,
  userId,
  requestId,
  validMessages,
  lastUserMessage,
  processedMeta,
  isNewThread,
  memoryRetrieveTimeMs,
  generatedImage,
  sharepicVariants,
  createdDocument,
  createdBoard,
  agenticSteps,
  langfuseTraceId,
  pendingId,
  userMessageId,
  agentId,
  rawDocMentionIds,
  rawBoardIds,
  resolvedPause,
  memoryReviewRun,
}: PersistStageParams): Promise<StreamHandlerResult> {
  // === Stage 4: Persist & complete ===
  // Stop the placeholder writer BEFORE persist: its final throttle write
  // must not race the finalize UPDATE (both write the same row).
  await cleanupPending(false);
  // === Stage 4a: save_as_doc ===
  // Runs BEFORE the persist kickoff: the document belongs to this turn's
  // message. Persisting first left the turn without `createdDocument`, so the
  // card vanished on reload and `read_artifact` on the next turn found no
  // document in the thread — the model then read a different one (#5134).
  let turnDocument = createdDocument;
  if (classifiedState.intent === 'save_as_doc' && fullText) {
    const lastUserText = lastUserMessage ? extractTextContent(lastUserMessage.content) : '';
    // Same transcript builder the other create turns use, so "speicher das
    // als Dokument" and "mach ein PDF draus" see the same thread. It used to
    // be a hand-rolled `slice(-4)` here and nothing at all there. The answer
    // being saved is generated in THIS turn and is not in `validMessages`
    // yet, so it is appended.
    const conversationContext = [
      buildCreateTurnContext(validMessages),
      `assistant: ${fullText.slice(0, 3000)}`,
    ]
      .filter((part) => part.trim())
      .join('\n');

    turnDocument =
      (await contributeDocumentToOpenTurn({
        sse,
        req,
        userId,
        userContent: lastUserText,
        subtypeOverride: classifiedState.documentSubtype,
        conversationContext,
        intent: 'save_as_doc',
      })) ?? createdDocument;
  }

  // === Stage 4a': „Von selbst merken", review already finished ===
  // Written BEFORE the persist kickoff: the metadata is built from the state
  // when the write starts, so the chip must be in it by then. Only for a turn
  // that will save a message (same test as persistAssistantResponse);
  // everything else falls through to the late path below, which drops the
  // plan when no message was saved. The write is bounded (a hanging embedding
  // or Qdrant call must not hold `done`); a slow one is attached late, and
  // whatever no saved message carries is rolled back after the persist.
  const reviewPlan = memoryReviewRun?.ready() ?? null;
  const turnPersists =
    !!actualThreadId &&
    (!!fullText ||
      !!generatedImage ||
      sharepicVariants.length > 0 ||
      !!turnDocument ||
      !!finalState.createdBoard);
  const reviewAppliedNow = memoryReviewRun != null && reviewPlan !== null && turnPersists;
  let persistState = finalState;
  // The one in-flight early apply — reused by the follow-up, never restarted.
  let earlyApply: Promise<AppliedChange[]> | null = null;
  let earlyShown = false;
  if (memoryReviewRun && reviewPlan !== null && reviewAppliedNow) {
    earlyApply = applyMemoryReviewNow(memoryReviewRun, reviewPlan);
    const applied = await withinEarlyLimit(earlyApply);
    if (applied !== null) {
      earlyShown = true;
      if (applied.length > 0) {
        const memoryChanges = toWireChanges(applied);
        sse.send('memory_changes', { changes: memoryChanges });
        persistState = { ...finalState, memoryChanges };
      }
    } else {
      log.warn('[MemoryReview] early apply slower than its limit — attaching it late');
    }
  }

  // Kicked off here but awaited only after sse.end(): the client already
  // has the full response, so a slow Postgres write must not delay the
  // done event. persistAssistantResponse catches its own errors.
  const persistPromise = persistAssistantResponse({
    threadId: actualThreadId!,
    userId,
    fullText,
    finalState: persistState,
    classifiedState,
    generatedImage,
    sharepicVariants,
    createdDocument: turnDocument,
    isNewThread,
    lastUserMessage: lastUserMessage as ModelMessage,
    processedMeta,
    requestId,
    ...(agentId != null && { agentId }),
    ...(agenticSteps != null && { agenticSteps }),
    ...(langfuseTraceId != null && { traceId: langfuseTraceId }),
    ...(pendingId != null && { pendingMessageId: pendingId }),
    ...(userMessageId != null && { userMessageId }),
    ...(resolvedPause != null && { resolvedPause }),
  });

  // === Stage 4b: Emit confirm_action for intents that need user approval ===
  if (actualThreadId && classifiedState.intent !== 'save_as_doc') {
    await emitConfirmAction({
      sse,
      actualThreadId,
      userId,
      fullText,
      finalState,
      classifiedState,
      ...(rawDocMentionIds != null && { rawDocMentionIds }),
      ...(rawBoardIds != null && { rawBoardIds }),
    });
  }

  const totalTimeMs = Date.now() - finalState.startTime;
  sse.send('done', {
    ...(actualThreadId != null && { threadId: actualThreadId }),
    citations: finalState.citations,
    ...(finalState.loopMode != null && { loopMode: finalState.loopMode }),
    generatedImage,
    // Compound board turn: boards render from these `done` fields (no card
    // SSE), mirroring the single-pass @board-erstellen handler.
    ...(createdBoard != null && {
      boardId: createdBoard.boardId,
      boardGeneratedStructure: createdBoard.boardGeneratedStructure,
    }),
    metadata: {
      intent: finalState.intent,
      searchCount: finalState.searchCount || 0,
      totalTimeMs,
      ...(finalState.classificationTimeMs != null && {
        classificationTimeMs: finalState.classificationTimeMs,
      }),
      ...(finalState.searchTimeMs != null && { searchTimeMs: finalState.searchTimeMs }),
      ...(finalState.imageTimeMs != null && { imageTimeMs: finalState.imageTimeMs }),
      ...(finalState.summaryTimeMs != null && { summaryTimeMs: finalState.summaryTimeMs }),
      ...(memoryRetrieveTimeMs > 0 && { memoryRetrieveTimeMs }),
      ...(langfuseTraceId != null && { traceId: langfuseTraceId }),
      // Dezente Rezept-Attribution: welche Schreibvorgabe diesen Turn geformt
      // hat (Prompt-Tür oder `rezept_laden`). Titel + Mention, nie der Text.
      ...(finalState.usedRecipes?.length && { recipesUsed: finalState.usedRecipes }),
    },
  });

  log.info(`[ChatGraph] Complete: ${fullText.length} chars in ${totalTimeMs}ms`);
  // Await BEFORE ending the stream: the client keeps reading until the
  // stream closes, so a warning emitted here still reaches it. Previously
  // this ran after sse.end() and a failed persist had no way to be
  // reported — the turn looked perfect live and was gone on reload.
  const persistOutcome = await persistPromise;
  if (persistOutcome.discarded) sendChatWarning(sse, 'turn_discarded');
  else if (!persistOutcome.ok) sendChatWarning(sse, 'persist_failed');
  sse.end();
  // Safety net: if persist finalized (or skipped) but the placeholder is
  // still an empty streaming row (e.g. persist bailed on its own guard),
  // drop it so it can't read as an interrupted turn.
  if (pendingId) await discardPendingAssistantIfEmpty(pendingId).catch(() => {});
  // === „Von selbst merken", review still running at `done` ===
  // After the stream closed and never awaited: it writes only when the
  // answer was saved and attaches the chip to that row (shown on reload).
  if (memoryReviewRun) {
    const savedId = persistOutcome.discarded ? null : (persistOutcome.messageId ?? null);
    if (earlyApply) {
      // Shown live and saved with the message: done. Shown but not saved →
      // roll back. Too slow to show → attach to the saved row (or roll back).
      if (!(earlyShown && savedId)) {
        void settleMemoryChanges(memoryReviewRun, earlyShown ? null : savedId, earlyApply);
      }
    } else if (savedId) {
      void applyMemoryReviewLate(memoryReviewRun, savedId);
    }
  }
  return { status: 200 as const, body: undefined };
}
