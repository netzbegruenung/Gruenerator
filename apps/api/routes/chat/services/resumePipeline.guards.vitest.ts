/**
 * A turn resumed after a pre-loop clarification streams one respond generation
 * with no tool mounted — the same shape as the single-pass turn. Its text went
 * to the database unchecked: a citation number without a source, or a claim
 * about a step that never ran, was persisted as written.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { runChatGraphResume } from './resumePipeline.js';
import { createNullSSE } from './sseHelpers.js';

import type { Request } from 'express';

vi.mock('../../../utils/logger.js', () => ({
  createLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
}));

vi.mock('../../../agents/langgraph/ChatGraph/index.js', () => ({
  buildTurnPrompt: async () => ({ systemMessage: 'system', turnPaste: null }),
  restoreAttachmentsDroppedWithHistory: (_state: unknown, system: string) => system,
}));
vi.mock('../../../agents/langgraph/ChatGraph/types.js', () => ({}));
vi.mock('../../../services/ai/promptCacheKey.js', () => ({
  promptCacheKeyForThread: () => 'key',
}));
vi.mock('../../../services/chat/resumableStreams.js', () => ({
  startStreamRecorder: async () => null,
}));
vi.mock('../../../services/telemetry/langfuseTelemetry.js', () => ({
  BOTH_LANES_FAILED: 'both lanes failed',
  buildAiTelemetry: () => null,
  withLangfuseTrace: async (
    _options: unknown,
    run: (trace: { traceId: string; update: () => void }) => Promise<unknown>
  ) => run({ traceId: 'trace-1', update: () => {} }),
}));
vi.mock('../agents/providers.js', () => ({ getContextWindow: () => 32_000 }));
vi.mock('./agenticLoop/approvalResume.js', () => ({}));
vi.mock('./agenticLoop/clarificationResume.js', () => ({}));
vi.mock('./agenticLoop/clientToolRegistry.js', () => ({}));
vi.mock('./agenticLoop/clientToolResume.js', () => ({}));
vi.mock('./attachmentProcessingService.js', () => ({}));
vi.mock('./confirmActionService.js', () => ({ persistedConfirmCards: async () => [] }));
vi.mock('./contextPruningService.js', () => ({
  applyCompaction: async (_thread: string, messages: unknown[], systemMessage: string) => ({
    systemMessage,
    messages,
  }),
  pruneMessages: (messages: unknown[]) => messages,
}));
vi.mock('./imageVisibility.js', () => ({ imageVisibility: () => 'none' }));
vi.mock('./intentExecutionService.js', () => ({}));
vi.mock('./loopClarificationStateStore.js', () => ({
  loopClarificationStateStore: { get: async () => null, delete: vi.fn() },
}));
vi.mock('./loopClientToolStateStore.js', () => ({ loopClientToolStateStore: {} }));
vi.mock('./pendingAssistantWriter.js', () => ({
  createPendingAssistantWriter: () => ({ onText: () => {}, stop: async () => {} }),
}));
vi.mock('./threadAccessService.js', () => ({ canWriteThread: async () => false }));
vi.mock('./threadPersistenceService.js', () => ({
  getUser: () => ({ id: 'u1' }),
  createPendingAssistantMessage: async () => 'pending-1',
  deleteEmptyStreamingRows: async () => {},
  discardPendingAssistantIfEmpty: async () => {},
}));
vi.mock('./turnMaterial.js', () => ({ turnMaterialChars: () => 0 }));

const streamed = vi.hoisted(() => ({ text: '' }));
vi.mock('./responseStreamingService.js', () => ({
  resolveModel: async () => ({ contextWindow: 32_000 }),
  buildMessagesForAI: (_system: string, messages: unknown[]) => messages,
  streamForResolution: vi.fn(),
  streamWithFallback: async () => streamed.text,
}));

vi.mock('./pipelineStateStore.js', () => ({
  pipelineStateStore: {
    get: async () => ({
      classifiedState: {
        intent: 'search',
        messages: [{ role: 'user', content: 'Was fordern die Grünen beim Radverkehr?' }],
        searchResults: [],
        citations: [],
        agentConfig: { provider: 'mistral', model: 'm', identifier: 'a', params: {} },
      },
      requestContext: {
        userId: 'u1',
        processedMeta: [],
        validMessages: [{ role: 'user', content: 'Was fordern die Grünen beim Radverkehr?' }],
        actualThreadId: 't1',
        modelId: 'auto',
        // Search switched off for this turn: the test is about the text, not retrieval.
        enabledTools: { search: false },
      },
    }),
    delete: vi.fn(),
  },
}));

const persisted = vi.hoisted(() => ({ texts: [] as string[] }));
vi.mock('./postResponseService.js', () => ({
  persistResumedResponse: async (args: { fullText: string }) => {
    persisted.texts.push(args.fullText);
    return { ok: true, discarded: false };
  },
}));

async function resume(text: string) {
  streamed.text = text;
  const sse = createNullSSE();
  const events: { type: string; data: Record<string, unknown> }[] = [];
  const send = sse.send.bind(sse);
  sse.send = ((type: string, data: Record<string, unknown>) => {
    events.push({ type, data });
    return send(type as never, data as never);
  }) as typeof sse.send;
  await runChatGraphResume({
    req: {} as Request,
    body: { threadId: 't1', resume: 'In Köln' } as never,
    sse,
  });
  return events;
}

describe('runChatGraphResume — the streamed answer passes the output guards', () => {
  beforeEach(() => {
    persisted.texts.length = 0;
  });

  it('persists the answer without a citation number that has no source', async () => {
    const events = await resume('Die Grünen fordern mehr Radwege [7].');

    expect(persisted.texts).toHaveLength(1);
    expect(persisted.texts[0]).not.toContain('[7]');
    expect(persisted.texts[0]).toContain('Die Grünen fordern mehr Radwege');
    // The deltas are already on the wire, so the client is told to replace them.
    const completion = events.find((e) => e.type === 'completion');
    expect(completion?.data.text).toBe(persisted.texts[0]);
  });

  it('leaves a clean answer alone and sends no replacement', async () => {
    const events = await resume('Die Grünen fordern mehr Radwege.');

    expect(persisted.texts).toEqual(['Die Grünen fordern mehr Radwege.']);
    expect(events.some((e) => e.type === 'completion')).toBe(false);
  });
});
