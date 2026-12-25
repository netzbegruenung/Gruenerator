/**
 * ts-rest contract router for /api/chat-graph
 *
 * Contract-driven router from @ts-rest/express; sole handler for the
 * chat-graph SSE endpoints (stream, resume).
 *
 * Because both endpoints produce Server-Sent Events (SSE), the ts-rest
 * handler performs body validation and then delegates the actual response
 * to the SSE helpers. The contract provides typed request-body validation;
 * the SSE stream itself is opaque from ts-rest's perspective.
 *
 * The handlers are kept thin:
 * - `stream` builds the request context (./services/streamContext), then runs
 *   the turn stages from ./streamStages in order. This file sequences them and
 *   owns only what spans the whole turn: the placeholder-row cleanup and the
 *   error catch. Each stage either hands its outputs to the next or reports
 *   `handled` — meaning it already wrote the whole SSE response.
 * - `resume` delegates wholesale to ./services/resumePipeline.
 *
 * Stage order is the wire contract: the SSE events they emit must not be
 * reordered or deduplicated. ./__integration__ mounts this router for real and
 * asserts exactly that.
 */

import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

import { chatGraphContract } from '@gruenerator/contracts';
import { sanitizeMentionTokens } from '@gruenerator/shared/utils';
import { createExpressEndpoints, initServer } from '@ts-rest/express';

import { sessionHasAiConsent } from '../../middleware/requireAiConsent.js';
import { resumableStreams, startStreamRecorder } from '../../services/chat/resumableStreams.js';
import { type ThreadRunLease } from '../../services/chat/threadRunLock.js';
import { checkElicitationAnswer } from '../../services/mcp/elicitationForm.js';
import { elicitationStore } from '../../services/mcp/elicitationStore.js';
import { countUserTurns } from '../../services/memory/memoryReview.js';
import { logContractValidationError } from '../../utils/contractValidationLogger.js';
import { createLogger } from '../../utils/logger.js';
import { ThreadId, UserId } from '../../utils/types/branded.js';

import { ELICITATION_WAIT_MS } from './services/mcpElicitationBroker.js';
import { extractTextContent } from './services/messageHelpers.js';
import { createPendingAssistantWriter } from './services/pendingAssistantWriter.js';
import { runChatGraphResume } from './services/resumePipeline.js';
import { createSSEStream, SSEWriter, sseInternalError } from './services/sseHelpers.js';
import { buildStreamContext } from './services/streamContext.js';
import { canAccessThread, canWriteThread } from './services/threadAccessService.js';
import {
  discardPendingAssistantIfEmpty,
  getAssistantMessageThreadId,
  getUser,
  isStreamTurnSender,
} from './services/threadPersistenceService.js';
import { createTurnDeadline } from './services/turnDeadline.js';
import { runActionGateStage } from './streamStages/actionGateStage.js';
import { runArtifactEmitStage } from './streamStages/artifactEmitStage.js';
import { suspendForLoopClarification } from './streamStages/clarificationLoopSuspend.js';
import { runClarificationStage } from './streamStages/clarificationStage.js';
import { runClassifyStage } from './streamStages/classifyStage.js';
import { suspendForLoopClientTool } from './streamStages/clientToolLoopSuspend.js';
import { runCreateIntentStage } from './streamStages/createIntentStage.js';
import { runEarlyHandlerStage } from './streamStages/earlyHandlerStage.js';
import { runForcedIntentStage } from './streamStages/forcedIntentStage.js';
import { startMemoryReview } from './streamStages/memoryReviewStage.js';
import { runPersistStage } from './streamStages/persistStage.js';
import { runRecallStage } from './streamStages/recallStage.js';
import { runResponseStage } from './streamStages/responseStage.js';
import { runRoutingStage } from './streamStages/routingStage.js';
import { runSharepicTopicStage } from './streamStages/sharepicTopicStage.js';
import { suspendForToolApproval } from './streamStages/toolApprovalSuspend.js';
import { type SuspendTurnBase } from './streamStages/turnEnd.js';

import type { Application, Request } from 'express';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';

const log = createLogger('chatGraphContractRouter');

const s = initServer();

export const chatGraphContractRouter = s.router(chatGraphContract, {
  stream: async (args) => {
    const { req } = args;
    const sse = createSSEStream(args.res);
    const requestId = `req_${Date.now()}`;
    log.info('[chatGraphContract] stream handler entered, request_id=%s', requestId);

    // Die einzige Frist über dem GANZEN Zug — hier und nicht im Loop, weil
    // Klassifikation und Suche davor liegen und je eigene, unabhängige
    // Provider-Fristen mitbringen. Siehe turnDeadline.ts.
    const turnDeadline = createTurnDeadline(requestId, sse.personWait);
    // Der Stopp-Knopf eines aufgezeichneten Zuges (resumableStreams.ts).
    const cancelTurn = new AbortController();

    // Turn persistence (WP-B): the placeholder assistant row + its streaming
    // writer. Declared in the handler scope (not inside the try) so the outer
    // catch can run cleanupPending too. Assigned once the context is built.
    let pendingId: string | null = null;
    let pendingWriter: ReturnType<typeof createPendingAssistantWriter> | null = null;
    // Must run on EVERY return path after the placeholder is created:
    //  - discard=false before the main persist (stop the writer so its last
    //    throttle write can't race the finalize UPDATE);
    //  - discard=true on aborts/handler-takeovers/catch (drops the row only if
    //    it stayed empty; a row with partial text survives as an aborted turn).
    const cleanupPending = async (discard: boolean): Promise<void> => {
      sse.setTextListener(undefined);
      await pendingWriter?.stop().catch(() => {});
      if (discard && pendingId) await discardPendingAssistantIfEmpty(pendingId).catch(() => {});
    };

    // One running turn per thread (threadRunLock.ts): taken in buildStreamContext,
    // released in the `finally` below on every way the turn can end.
    let runLease: ThreadRunLease | null = null;

    try {
      const ctxResult = await buildStreamContext({ req, body: args.body, sse, requestId });
      if (ctxResult.done) {
        return { status: 200 as const, body: undefined };
      }
      runLease = ctxResult.ctx.runLease;
      sse.personWait.onBegin(() => void runLease?.extend(ELICITATION_WAIT_MS));

      // Destructure the context into the same identifiers the staged pipeline
      // below was written against (requestId is already in scope from above).
      const {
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
      } = ctxResult.ctx;
      // The whitelisted record (agent array applied in initializeChatState),
      // NOT the raw body copy: the single-pass stages, the suspend base and the
      // persisted requestContext must gate on the same record as the loop.
      const enabledTools = initialState.enabledTools;

      // „Von selbst merken": plans next to the answer, never awaited here; only
      // the persist stage writes (memoryReviewStage.ts). Null = off for this turn.
      const sessionUser = getUser(req);
      const memoryReviewRun = startMemoryReview({
        userId,
        threadId: actualThreadId,
        groupId: initialState.project?.id ?? null,
        messages: validMessages,
        lastIsPaste: promptIsPastedText,
        gate: {
          memoryEnabled,
          autoEnabled: sessionUser?.memory_auto_enabled === true,
          aiConsent: sessionUser ? sessionHasAiConsent(sessionUser) : false,
          temporary: initialState.temporaryChat === true,
          regenerate: args.body.regenerate === true,
          userTurn: countUserTurns(validMessages),
          platform: args.body.platform ?? null,
        },
        // A cancelled turn stops paying for the review's model call.
        signal: cancelTurn.signal,
      });

      // A placeholder assistant row was minted in buildStreamContext. Its writer
      // accumulates the streamed reply so an aborted/crashed turn keeps whatever
      // streamed. The SSE text listener is registered LATER — right before the
      // main respond stage — so the many handler branches below (sharepic/
      // board/… which stream their own text_delta AND persist their own rows)
      // never pollute the placeholder.
      pendingId = pendingAssistantMessageId;
      pendingWriter = pendingId ? createPendingAssistantWriter(pendingId) : null;
      // The placeholder id doubles as the resumable-stream id: a client that
      // reloads finds the row still streaming and re-attaches under its id.
      const recorder = pendingId
        ? await startStreamRecorder(pendingId, {
            onCancelled: () => {
              log.info(`[ChatGraph] turn cancelled by the client request_id=${requestId}`);
              cancelTurn.abort();
            },
          })
        : null;
      if (recorder && pendingId) sse.attachRecorder(recorder, pendingId);
      else sse.disableRecording();

      const {
        agentId,
        forcedTools: bodyForcedTools,
        documentIds: rawDocumentIds,
        documentChatIds: rawDocumentChatIds,
        docMentionIds: rawDocMentionIds,
        boardIds: rawBoardIds,
        currentDocument: rawCurrentDocument,
        currentBoard: rawCurrentBoard,
        currentCanvas: rawCurrentCanvas,
        currentSharepic: rawCurrentSharepic,
        currentSocialPost: rawCurrentSocialPost,
      } = args.body;

      // Durable mention tokens (parsed in streamContext) are the source of
      // truth; legacy body forcedTools (older clients) union in. Regex edit
      // heuristics below need the text with tokens fully removed — labels like
      // "Bild generieren" would false-positive their noun patterns.
      const mergedForcedTools = [
        ...new Set([...(bodyForcedTools ?? []), ...mentionTokenFields.forcedTools]),
      ];
      const forcedTools = mergedForcedTools.length > 0 ? mergedForcedTools : undefined;
      const lastUserTextNoMentions = sanitizeMentionTokens(lastUserTextRaw, 'remove');

      // === Stage 1: Classify ===
      const classifiedState = await runClassifyStage({
        initialState,
        validMessages,
        lastUserTextNoMentions,
        sse,
      });

      // The turn-wide half of the two early-exit paths. `forcedTool` is NOT in
      // here: it is still being decided while these are already in scope, so
      // every suspend passes the current value at the call site.
      const suspendBase: SuspendTurnBase = {
        sse,
        classifiedState,
        cleanupPending,
        userId,
        agentId,
        enabledTools,
        modelId,
        isNewThread,
        processedMeta,
        userMessageId,
        imageAttachments,
        memoryContext,
        memoryRetrieveTimeMs,
        validMessages,
        rawDocumentIds,
        startTime: initialState.startTime,
      };

      log.info(
        `[ChatGraph] forcedTools received: ${JSON.stringify(forcedTools)}, classifier intent: ${classifiedState.intent}`
      );

      // === Mention-forced intents (plus image_edit style + rehydration) ===
      const {
        isCompound,
        forcedTool: mentionForcedTool,
        universalEditForced,
      } = await runForcedIntentStage({
        sse,
        classifiedState,
        initialState,
        notebookIds,
        agentId,
        forcedTools,
        lastUserTextNoMentions,
        lastUserMessage,
        imageAttachments,
        actualThreadId,
      });
      // Still a `let`: the sharepic-refinement branch below is the one later
      // stage that can also pin the intent.
      let forcedTool = mentionForcedTool;

      // === Early handler branches (social post / sharepic edit) ===
      const early = await runEarlyHandlerStage({
        sse,
        req,
        classifiedState,
        initialState,
        cleanupPending,
        actualThreadId,
        userId,
        lastUserMessage,
        lastUserTextNoMentions,
        imageAttachments,
        universalEditForced,
        rawCurrentSharepic,
        rawCurrentSocialPost,
      });
      if (early.handled) return early.result;
      const { sharepicRefinement } = early;
      if (early.forcedTool) forcedTool = true;

      // === Gates: may this turn make a sharepic / persist an artifact? ===
      await runActionGateStage({
        classifiedState,
        initialState,
        forcedTool,
        lastUserTextNoMentions,
        actualThreadId,
      });

      sse.send('progress_step', {
        stepId: classifyStepId,
        toolName: 'classify',
        title: 'Verstehe Anfrage…',
        status: 'completed',
      });

      const lastUserText = lastUserMessage ? extractTextContent(lastUserMessage.content) : '';

      // === Routing: agentic loop or single pass, and which editor variant ===
      // `plan` ist die EINE Turn-Entscheidung (siehe agenticLoop/turnPlan.ts);
      // der Intent darin ist endgültig, hier wird nichts mehr umgeschrieben.
      const { plan, pipelineAgent, pipelineOriginal } = runRoutingStage({
        sse,
        classifiedState,
        requestId,
        enabledTools,
        notebookIds,
        imageAttachments,
        lastUserText,
        lastUserTextNoMentions,
        promptIsPastedText,
        forcedTool,
        isCompound,
        sharepicRefinement,
        rawCurrentDocument,
        rawCurrentBoard,
        rawCurrentCanvas,
        rawBoardIds,
        mentionBoardIds: mentionTokenFields.boardIds,
      });

      // === Recall: past-work context enrichment ===
      await runRecallStage({
        sse,
        classifiedState,
        actualThreadId,
        userId,
        lastUserMessage,
        isNewThread,
        memoryEnabled,
      });

      // === HITL: clarification ===
      const clarification = await runClarificationStage({
        sse,
        classifiedState,
        initialState,
        suspendBase,
        forcedTool,
        isCompound,
        actualThreadId,
      });
      if (clarification.handled) return clarification.result;

      // === Artifact-creating turns, then the sharepic-topic HITL gate ===
      const created = await runCreateIntentStage({
        sse,
        req,
        classifiedState,
        cleanupPending,
        actualThreadId,
        userId,
        lastUserMessage,
        forcedTools,
        runAgentic: plan.runAgentic,
        rawDocMentionIds,
        rawDocumentChatIds,
      });
      if (created.handled) return created.result;

      const sharepicTopic = await runSharepicTopicStage({
        sse,
        classifiedState,
        suspendBase,
        forcedTool,
        actualThreadId,
        sharepicRefinement,
        lastUserTextNoMentions,
      });
      if (sharepicTopic.handled) return sharepicTopic.result;

      // === Stages 2 + 3: Response generation ===
      const response = await runResponseStage({
        sse,
        req,
        classifiedState,
        cleanupPending,
        pendingId,
        pendingWriter,
        runAgentic: plan.runAgentic,
        pipelineAgent,
        pipelineOriginal,
        requestId,
        userId,
        actualThreadId,
        agentId,
        modelId,
        enabledTools,
        validMessages,
        contextWindowTokens,
        imageAttachments,
        threadToolHistory,
        lastUserText,
        forcedTool,
        sharepicRefinement,
        turnSignal: turnDeadline.signal,
        cancelSignal: cancelTurn.signal,
      });
      if (response.handled) return response.result;
      const {
        finalState,
        fullText,
        generatedImage,
        sharepicVariants,
        createdDocument,
        createdBoard,
        agenticSteps,
        langfuseTraceId,
      } = response;

      // Der Zug pausiert (Rückfrage oder Werkzeug-Freigabe): er endet hier,
      // der Rest (Artefakt-Auslöser, Persistenz) läuft erst in der Fortsetzung.
      // Beide Pausen speichern denselben Anfragekontext.
      if (
        (response.pendingAsk || response.pendingClientTool || response.pendingApproval?.length) &&
        actualThreadId
      ) {
        const suspendRequestContext = {
          userId,
          agentId: agentId ?? 'gruenerator-universal',
          enabledTools: enabledTools ?? {},
          ...(modelId != null && { modelId }),
          actualThreadId,
          isNewThread,
          processedMeta,
          userMessageId,
          imageAttachments,
          memoryContext,
          memoryRetrieveTimeMs,
          validMessages,
          forcedTool,
          ...(rawDocumentIds != null && { rawDocumentIds }),
        };
        if (response.pendingAsk) {
          return await suspendForLoopClarification({
            sse,
            threadId: actualThreadId,
            classifiedState,
            requestContext: suspendRequestContext,
            pendingAsk: response.pendingAsk,
            partialText: fullText,
            priorSteps: agenticSteps ?? [],
            pendingId,
            startTime: initialState.startTime,
          });
        }
        if (response.pendingClientTool) {
          return await suspendForLoopClientTool({
            sse,
            threadId: actualThreadId,
            classifiedState,
            requestContext: suspendRequestContext,
            pendingClientTool: response.pendingClientTool,
            partialText: fullText,
            priorSteps: agenticSteps ?? [],
            pendingId,
            startTime: initialState.startTime,
          });
        }
        return await suspendForToolApproval({
          sse,
          threadId: actualThreadId,
          classifiedState,
          requestContext: suspendRequestContext,
          pendingApproval: response.pendingApproval as NonNullable<typeof response.pendingApproval>,
          heldClientTool: response.heldClientTool ?? null,
          partialText: fullText,
          priorSteps: agenticSteps ?? [],
          pendingId,
          startTime: initialState.startTime,
        });
      }

      // === Stages 3b–3c: chart / artifact / editor-surface triggers ===
      runArtifactEmitStage({ sse, finalState, fullText });

      // === Stage 4: Persist & complete ===
      return await runPersistStage({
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
        memoryReviewRun,
      });
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      const errorStack = error instanceof Error ? error.stack : undefined;
      const { agentId, threadId, modelId } = args.body;
      log.error(
        `[ChatGraph] Controller error: ${errorMessage} ` +
          `(agentId=${agentId ?? 'default'}, threadId=${threadId ?? 'new'}, modelId=${modelId ?? 'default'})`
      );
      if (errorStack) log.error(`[ChatGraph] Stack: ${errorStack}`);
      if (!(error instanceof Error))
        log.error(`[ChatGraph] Raw error: ${JSON.stringify(error)?.slice(0, 500)}`);
      // Best-effort: stop the writer and drop the placeholder only if empty. A
      // row that already streamed partial text stays 'streaming' → renders as an
      // aborted turn; discard clears just the empty one.
      await cleanupPending(true).catch(() => {});
      sseInternalError(sse, error);
      return { status: 200 as const, body: undefined };
    } finally {
      turnDeadline.clear();
      await runLease?.release();
    }
  },

  resume: async (args) => {
    const sse = createSSEStream(args.res);
    return runChatGraphResume({ req: args.req, body: args.body, sse });
  },

  reattachStream: async ({ req, res, params }) => {
    const denied = await checkStreamAccess(req, params.streamId, 'read');
    if (denied) return denied;
    const stream = await resumableStreams.resume(params.streamId).catch((err: unknown) => {
      log.warn(`[reattachStream] ${params.streamId} not resumable:`, err);
      return null;
    });
    if (!stream) return { status: 204 as const, body: undefined };
    SSEWriter.initHeaders(res);
    // pipeline() destroys the reader when the client leaves, which cancels the
    // store's tail loop; the producer keeps writing for the next reattach.
    // swallow-ok: rejects when the client leaves mid-replay — nothing to report to anyone
    await pipeline(Readable.fromWeb(stream as WebReadableStream<Uint8Array>), res).catch(() => {});
    return { status: 200 as const, body: undefined };
  },

  cancelStream: async ({ req, params }) => {
    const denied = await checkStreamSender(req, params.streamId);
    if (denied) return denied;
    // Deleting the stream makes the producer's next append fail as `missing`,
    // which aborts the turn on whichever worker runs it (resumableStreams.ts).
    await resumableStreams.delete(params.streamId).catch((err: unknown) => {
      log.warn(`[cancelStream] ${params.streamId} could not be cancelled:`, err);
    });
    return { status: 204 as const, body: undefined };
  },

  wrapUpStream: async ({ req, params, body }) => {
    const denied = await checkStreamSender(req, params.streamId);
    if (denied) return denied;
    await resumableStreams.setWrapUp(params.streamId, body.requested).catch((err: unknown) => {
      log.warn(`[wrapUpStream] ${params.streamId} not updated:`, err);
    });
    return { status: 204 as const, body: undefined };
  },

  answerElicitation: async ({ req, params, body }) => {
    const userId = getUser(req)?.id;
    if (!userId) return { status: 401 as const, body: { error: 'Unauthorized' } };
    const gone = { status: 404 as const, body: { error: 'Diese Frage ist nicht mehr offen.' } };
    try {
      const question = await elicitationStore.find(userId, params.elicitationId);
      if (!question) return gone;
      let content = null;
      if (body.action === 'accept' && question.mode === 'form') {
        const checked = checkElicitationAnswer(question.fields, body.content ?? {});
        if (!checked.ok) return { status: 400 as const, body: { error: checked.message } };
        content = checked.content;
      }
      const delivered = await elicitationStore.answer(params.elicitationId, {
        action: body.action,
        content,
      });
      return delivered ? { status: 204 as const, body: undefined } : gone;
    } catch (err) {
      log.warn(`[answerElicitation] ${params.elicitationId} not delivered:`, err);
      return {
        status: 503 as const,
        body: { error: 'Die Antwort kam nicht an. Bitte versuch es noch einmal.' },
      };
    }
  },
});

/** Who may end a running turn. */
async function checkStreamSender(
  req: Request,
  streamId: string
): Promise<{ status: 401 | 404; body: { error: string } } | null> {
  // Write access: a reader of a shared thread must not stop the owner's turn.
  const denied = await checkStreamAccess(req, streamId, 'write');
  if (denied) return denied;
  // And only the sender stops their own answer: a teammate who can write the
  // thread sees it run but cannot end it. 404, like no access at all.
  const userId = getUser(req)?.id;
  return userId && (await isStreamTurnSender(streamId, userId))
    ? null
    : { status: 404, body: { error: 'Stream not found' } };
}

async function checkStreamAccess(
  req: Request,
  streamId: string,
  level: 'read' | 'write'
): Promise<{ status: 401 | 404; body: { error: string } } | null> {
  const user = getUser(req);
  if (!user?.id) return { status: 401, body: { error: 'Unauthorized' } };
  const threadId = await getAssistantMessageThreadId(streamId);
  const allowed =
    threadId !== null &&
    (level === 'write'
      ? await canWriteThread(ThreadId(threadId), UserId(user.id))
      : await canAccessThread(ThreadId(threadId), UserId(user.id)));
  // 404 for both: an id of someone else's thread must not be confirmable.
  return allowed ? null : { status: 404, body: { error: 'Stream not found' } };
}

/**
 * Mount the ts-rest contract router onto an Express app instance.
 */
export function mountChatGraphContractRouter(app: Application): void {
  createExpressEndpoints(chatGraphContract, chatGraphContractRouter, app, {
    requestValidationErrorHandler: logContractValidationError(log, 'chatGraphContract'),
  });
}
