import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * #5134: a save_as_doc document belongs to the turn's persisted message. When
 * the persist was kicked off before the document existed, the message carried
 * no `createdDocument` — the card vanished on reload and `read_artifact` on the
 * next turn found no document in the thread, so the model read a different one.
 */

const order: string[] = [];
const doc = { documentId: 'd1', title: 'Trinkbrunnen', subtype: 'antrag', url: '/docs/d1' };

const contributeDocumentToOpenTurn = vi.fn(async (_opts: unknown) => {
  order.push('contribute');
  return doc as typeof doc | null;
});
vi.mock('../services/intentExecutionService.js', () => ({
  contributeDocumentToOpenTurn: (opts: unknown) => contributeDocumentToOpenTurn(opts),
}));

const persistAssistantResponse = vi.fn(async (_p: { createdDocument?: unknown }) => {
  order.push('persist');
  return { ok: true };
});
vi.mock('../services/postResponseService.js', () => ({
  persistAssistantResponse: (p: { createdDocument?: unknown }) => persistAssistantResponse(p),
}));

vi.mock('../services/confirmActionService.js', () => ({ emitConfirmAction: vi.fn() }));
vi.mock('../services/createTurn.js', () => ({ buildCreateTurnContext: () => '' }));
vi.mock('../services/threadPersistenceService.js', () => ({
  discardPendingAssistantIfEmpty: vi.fn(async () => {}),
}));

const applyMemoryReviewNow = vi.fn(async (_run: unknown, _ops: unknown) => {
  order.push('review-apply');
  return [{ id: 'm1', kind: 'fakt', text: 'Ist Stadträtin.', action: 'added' }];
});
const applyMemoryReviewLate = vi.fn(async (_run: unknown, _messageId: string) => {});
vi.mock('./memoryReviewStage.js', () => ({
  applyMemoryReviewNow: (r: unknown, o: unknown) => applyMemoryReviewNow(r, o),
  applyMemoryReviewLate: (r: unknown, m: string) => applyMemoryReviewLate(r, m),
}));

const { runPersistStage } = await import('./persistStage.js');

function run(intent: string, extra: Record<string, unknown> = {}) {
  const state = { intent, startTime: Date.now(), citations: [] };
  return runPersistStage({
    sse: { send: vi.fn(), end: vi.fn(), isEnded: () => false },
    req: {},
    finalState: state,
    classifiedState: state,
    cleanupPending: async () => {},
    fullText: 'Antrag auf weitere Trinkbrunnen …',
    actualThreadId: 't1',
    userId: 'u1',
    requestId: 'r1',
    validMessages: [],
    lastUserMessage: { role: 'user', content: 'Erstelle ein Dokument: Antrag Trinkbrunnen' },
    processedMeta: {},
    isNewThread: false,
    memoryRetrieveTimeMs: 0,
    generatedImage: null,
    sharepicVariants: [],
    createdDocument: null,
    createdBoard: null,
    agenticSteps: undefined,
    langfuseTraceId: undefined,
    pendingId: null,
    userMessageId: null,
    agentId: undefined,
    rawDocMentionIds: undefined,
    rawBoardIds: undefined,
    ...extra,
  } as never);
}

beforeEach(() => {
  order.length = 0;
  contributeDocumentToOpenTurn.mockClear();
  persistAssistantResponse.mockClear();
  applyMemoryReviewNow.mockClear();
  applyMemoryReviewLate.mockClear();
});

describe('persist stage — save_as_doc', () => {
  it('persists the contributed document as the turn’s createdDocument', async () => {
    await run('save_as_doc');

    expect(order).toEqual(['contribute', 'persist']);
    expect(persistAssistantResponse.mock.calls[0]![0].createdDocument).toBe(doc);
  });

  it('persists the turn without a document when the contribution fails', async () => {
    contributeDocumentToOpenTurn.mockResolvedValueOnce(null);

    await run('save_as_doc');

    expect(persistAssistantResponse).toHaveBeenCalledTimes(1);
    expect(persistAssistantResponse.mock.calls[0]![0].createdDocument).toBeNull();
  });

  it('does not create a document for other intents', async () => {
    await run('universal');

    expect(contributeDocumentToOpenTurn).not.toHaveBeenCalled();
    expect(persistAssistantResponse).toHaveBeenCalledTimes(1);
  });
});

describe('persist stage — „Von selbst merken"', () => {
  const OPS = [{ action: 'add', kind: 'fakt', text: 'Ist Stadträtin.' }];
  const reviewRun = (plan: unknown) => ({ ready: () => plan });

  it('a ready plan is written before the persist, sent before done and carried into the message', async () => {
    const sse = { send: vi.fn(), end: vi.fn() };
    await run('universal', { sse, memoryReviewRun: reviewRun(OPS) });

    expect(order).toEqual(['review-apply', 'persist']);
    const events = sse.send.mock.calls.map((c) => c[0]);
    expect(events.indexOf('memory_changes')).toBeGreaterThanOrEqual(0);
    expect(events.indexOf('memory_changes')).toBeLessThan(events.indexOf('done'));
    const persisted = persistAssistantResponse.mock.calls[0]![0] as {
      finalState: { memoryChanges?: unknown };
    };
    expect(persisted.finalState.memoryChanges).toEqual([
      { id: 'm1', kind: 'fakt', text: 'Ist Stadträtin.', action: 'added' },
    ]);
    expect(applyMemoryReviewLate).not.toHaveBeenCalled();
  });

  it('a pending plan is applied late, into the saved message', async () => {
    persistAssistantResponse.mockResolvedValueOnce({ ok: true, messageId: 'msg1' } as never);
    const memoryReviewRun = reviewRun(null);
    const sse = { send: vi.fn(), end: vi.fn() };
    await run('universal', { sse, memoryReviewRun });

    expect(applyMemoryReviewNow).not.toHaveBeenCalled();
    expect(sse.send.mock.calls.map((c) => c[0])).not.toContain('memory_changes');
    expect(applyMemoryReviewLate).toHaveBeenCalledWith(memoryReviewRun, 'msg1');
  });

  it('writes nothing when no assistant message was saved', async () => {
    persistAssistantResponse.mockResolvedValueOnce({ ok: true, discarded: true } as never);
    await run('universal', { memoryReviewRun: reviewRun(null) });
    persistAssistantResponse.mockResolvedValueOnce({ ok: false } as never);
    await run('universal', { memoryReviewRun: reviewRun(null) });

    expect(applyMemoryReviewLate).not.toHaveBeenCalled();
  });

  it('does not apply early for a turn that saves nothing', async () => {
    await run('universal', { memoryReviewRun: reviewRun(OPS), fullText: '' });

    expect(applyMemoryReviewNow).not.toHaveBeenCalled();
  });

  it('does nothing without a review', async () => {
    await run('universal');

    expect(applyMemoryReviewNow).not.toHaveBeenCalled();
    expect(applyMemoryReviewLate).not.toHaveBeenCalled();
  });
});
