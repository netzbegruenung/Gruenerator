import { buildTurnPrompt } from '../../../../agents/langgraph/ChatGraph/index.js';
import { withLangfuseTrace } from '../../../../services/telemetry/langfuseTelemetry.js';
import { lastUserText } from '../messageHelpers.js';

import { streamAgenticResponse } from './agenticRespondService.js';

import type { StoredRequestContext } from '../pipelineStateStore.js';

type LoopParams = Parameters<typeof streamAgenticResponse>[0];

type ResumeParams = Pick<LoopParams, 'finalState' | 'requestId' | 'sse' | 'req' | 'grantedOnce'> & {
  threadId: string;
  resumeApproval: NonNullable<LoopParams['resumeApproval']>;
  requestContext: StoredRequestContext;
  partialText: string;
  reason: 'clarification' | 'approval' | 'client_tool';
};

/** Each continuation is a new request in the same session. Only the final
 * continuation supplies the feedback target for the entire visible answer. */
export async function streamResumedLoop(params: ResumeParams) {
  const { requestContext, partialText, reason, ...loop } = params;
  const { userId, agentId, modelId, validMessages } = requestContext;
  return withLangfuseTrace(
    {
      name: 'chat-turn',
      userId,
      sessionId: loop.threadId,
      hideContent: loop.finalState.privateContent === true,
      metadata: {
        requestId: loop.requestId,
        intent: loop.finalState.intent ?? 'agentic',
        resume: reason,
        ...(agentId && { agentId }),
        ...(modelId && { modelId }),
      },
    },
    async (trace) => {
      const input = lastUserText(validMessages) ?? '';
      // Rebuild after the pause because the turn state may have changed.
      const outcome = await streamAgenticResponse({
        ...loop,
        ...(await buildTurnPrompt(loop.finalState, { retrievalExpected: true, loop: true })),
        messages: validMessages,
        ...(modelId != null && { modelId }),
      });
      const mergedText = [partialText, outcome.fullText].filter((t) => t.trim()).join('\n\n');
      trace.update({ input, output: mergedText });
      return { outcome, mergedText, langfuseTraceId: trace.traceId };
    }
  );
}
