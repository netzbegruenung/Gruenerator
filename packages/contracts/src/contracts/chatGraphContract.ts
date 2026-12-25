/**
 * ts-rest contract for /api/chat-graph
 *
 * Covers the two POST endpoints in chatGraphController.ts:
 *   POST /api/chat-graph/stream  — main SSE chat stream
 *   POST /api/chat-graph/resume  — resume after clarification interrupt
 *
 * Both responses are SSE streams; the contract models the HTTP-level shape
 * (request body validation + status codes). The actual SSE event payload is
 * opaque to ts-rest and handled by the controller directly.
 */
import { initContract } from '@ts-rest/core';

import {
  chatStreamBodySchema,
  chatResumeBodySchema,
  chatGraphErrorResponseSchema,
  chatStreamIdParamsSchema,
  chatStreamWrapUpBodySchema,
} from '../schemas/chatGraph.js';
import {
  mcpElicitationAnswerBodySchema,
  mcpElicitationIdParamsSchema,
} from '../schemas/mcpElicitation.js';

const c = initContract();

// SSE endpoints: the response body is streamed manually via res.write(). We
// declare 200 as c.noBody() so ts-rest calls res.status(200).end() instead of
// res.json() after the handler returns — otherwise res.json sets headers on an
// already-ended SSE response and Express logs "Cannot set headers after they
// are sent to the client".
export const chatGraphContract = c.router(
  {
    /**
     * POST /api/chat-graph/stream
     * Process a chat message using the LangGraph ChatGraph with SSE progress events.
     */
    stream: {
      method: 'POST',
      path: '/api/chat-graph/stream',
      body: chatStreamBodySchema,
      responses: {
        200: c.noBody(),
        400: chatGraphErrorResponseSchema,
        401: chatGraphErrorResponseSchema,
        500: chatGraphErrorResponseSchema,
      },
      summary: 'Stream a ChatGraph response over SSE',
    },

    /**
     * POST /api/chat-graph/resume
     * Resume a previously interrupted ChatGraph pipeline after the user provides
     * a clarification answer.
     */
    resume: {
      method: 'POST',
      path: '/api/chat-graph/resume',
      body: chatResumeBodySchema,
      responses: {
        200: c.noBody(),
        400: chatGraphErrorResponseSchema,
        401: chatGraphErrorResponseSchema,
        500: chatGraphErrorResponseSchema,
      },
      summary: 'Resume an interrupted ChatGraph pipeline',
    },

    /**
     * GET /api/chat-service/streams/:streamId
     * Re-attach to a turn that is still running (reload, dropped connection).
     * Replays the turn's SSE bytes from the start, then tails it until done.
     * The stream id is the turn's placeholder assistant message id, announced
     * by the `stream_started` event. 204 = nothing left to attach to.
     * Not under /api/chat-graph: a reconnect is no new generation and must not
     * count against the generation rate limit.
     */
    reattachStream: {
      method: 'GET',
      path: '/api/chat-service/streams/:streamId',
      pathParams: chatStreamIdParamsSchema,
      responses: {
        200: c.noBody(),
        204: c.noBody(),
        401: chatGraphErrorResponseSchema,
        404: chatGraphErrorResponseSchema,
      },
      summary: 'Re-attach to a running chat turn over SSE',
    },

    /**
     * POST /api/chat-service/streams/:streamId/cancel
     * The stop button: ends the turn server-side, on whichever worker runs it.
     */
    cancelStream: {
      method: 'POST',
      path: '/api/chat-service/streams/:streamId/cancel',
      pathParams: chatStreamIdParamsSchema,
      body: c.noBody(),
      responses: {
        204: c.noBody(),
        401: chatGraphErrorResponseSchema,
        404: chatGraphErrorResponseSchema,
      },
      summary: 'Stop a running chat turn',
    },

    /**
     * POST /api/chat-service/streams/:streamId/wrap-up
     * A message is waiting: the turn ends regularly after its current step and
     * keeps its tool results and artifacts. A single-pass answer ignores it.
     */
    wrapUpStream: {
      method: 'POST',
      path: '/api/chat-service/streams/:streamId/wrap-up',
      pathParams: chatStreamIdParamsSchema,
      body: chatStreamWrapUpBodySchema,
      responses: {
        204: c.noBody(),
        401: chatGraphErrorResponseSchema,
        404: chatGraphErrorResponseSchema,
      },
      summary: 'End a running chat turn after its current step',
    },

    /**
     * POST /api/chat-service/elicitations/:elicitationId
     * The person's answer to a question of a connected MCP server
     * (`mcp_elicitation`). The call that asked is held open on the worker that
     * runs the turn. 404 = not this person's question, or no longer waiting.
     */
    answerElicitation: {
      method: 'POST',
      path: '/api/chat-service/elicitations/:elicitationId',
      pathParams: mcpElicitationIdParamsSchema,
      body: mcpElicitationAnswerBodySchema,
      responses: {
        204: c.noBody(),
        400: chatGraphErrorResponseSchema,
        401: chatGraphErrorResponseSchema,
        404: chatGraphErrorResponseSchema,
        503: chatGraphErrorResponseSchema,
      },
      summary: 'Answer a question of a connected MCP server',
    },
  },
  { pathPrefix: '' }
);
