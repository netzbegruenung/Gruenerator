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

// The real memoryReviewStage runs (settle, rollback, the early limit); only
// its heavy imports are stubbed. Each test builds a run with fake deps.
vi.mock('../../../database/services/PostgresService.js', () => ({
  getPostgresInstance: vi.fn(),
}));
vi.mock('../../../services/memory/memoryService.js', () => ({
  memoryService: { remove: vi.fn(), removeAuto: vi.fn(), replaceAuto: vi.fn() },
  MemoryRejectedError: class extends Error {},
}));
vi.mock('../../../services/ai/generate.js', () => ({ aiObject: vi.fn() }));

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
  const ADDED = {
    id: 'm1',
    kind: 'fakt',
    text: 'Ist Stadträtin.',
    action: 'added',
    previousText: null,
  };
  const REPLACED = {
    id: 'm2',
    kind: 'anweisung',
    text: 'Immer duzen, auch im Antrag.',
    action: 'replaced',
    previousText: 'Immer duzen.',
  };
  const WIRE = [
    { id: 'm1', kind: 'fakt', text: 'Ist Stadträtin.', action: 'added' },
    { id: 'm2', kind: 'anweisung', text: 'Immer duzen, auch im Antrag.', action: 'replaced' },
  ];

  /** A review run whose plan is `plan` (null = still running). */
  function reviewRun(plan: unknown, apply: () => Promise<unknown> = async () => [ADDED, REPLACED]) {
    const deps = {
      review: {
        plan: vi.fn(),
        apply: vi.fn(async () => {
          order.push('review-apply');
          return apply();
        }),
      },
      isSharedThread: vi.fn(async () => false),
      attachChanges: vi.fn(async () => true),
      forget: vi.fn(async () => true),
      restore: vi.fn(async () => null),
    };
    const settled = Promise.resolve(plan ?? OPS);
    return {
      run: { userId: 'u1', groupId: null, threadId: 't1', ready: () => plan, settled, deps },
      deps,
    };
  }

  /** The persist outcome for the next call, still recording its order. */
  function persistReturns(outcome: Record<string, unknown>) {
    persistAssistantResponse.mockImplementationOnce(async () => {
      order.push('persist');
      return outcome as never;
    });
  }

  const events = (sse: { send: ReturnType<typeof vi.fn> }) => sse.send.mock.calls.map((c) => c[0]);

  it('a ready plan is written before the persist, sent before done and carried into the message', async () => {
    const { run: memoryReviewRun, deps } = reviewRun(OPS);
    persistReturns({ ok: true, messageId: 'msg1' });
    const sse = { send: vi.fn(), end: vi.fn(), isEnded: () => false };
    await run('universal', { sse, memoryReviewRun });

    expect(order).toEqual(['review-apply', 'persist']);
    expect(events(sse).indexOf('memory_changes')).toBeGreaterThanOrEqual(0);
    expect(events(sse).indexOf('memory_changes')).toBeLessThan(events(sse).indexOf('done'));
    // Wire form on the stream and in the metadata — no undo text.
    const sent = sse.send.mock.calls.find((c) => c[0] === 'memory_changes')![1];
    expect(sent).toEqual({ changes: WIRE });
    const persisted = persistAssistantResponse.mock.calls[0]![0] as {
      finalState: { memoryChanges?: unknown };
    };
    expect(persisted.finalState.memoryChanges).toEqual(WIRE);
    expect(deps.review.apply).toHaveBeenCalledTimes(1);
    expect(deps.forget).not.toHaveBeenCalled();
    expect(deps.restore).not.toHaveBeenCalled();
  });

  it('early apply, then a discarded persist: adds forgotten, replaces restored', async () => {
    const { run: memoryReviewRun, deps } = reviewRun(OPS);
    persistReturns({ ok: true, discarded: true });
    await run('universal', { memoryReviewRun });

    await vi.waitFor(() => expect(deps.restore).toHaveBeenCalled());
    expect(deps.forget).toHaveBeenCalledWith('u1', 'm1');
    expect(deps.restore).toHaveBeenCalledWith('u1', 'm2', 'Immer duzen.', null);
    expect(deps.attachChanges).not.toHaveBeenCalled();
  });

  it('early apply, then a failed persist without a message: rolled back too', async () => {
    const { run: memoryReviewRun, deps } = reviewRun(OPS);
    persistReturns({ ok: false });
    await run('universal', { memoryReviewRun });

    await vi.waitFor(() => expect(deps.forget).toHaveBeenCalledWith('u1', 'm1'));
  });

  it('a slow early apply holds neither done nor the persist, and is attached late — applied once', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      let finish: (v: unknown) => void = () => {};
      const slow = new Promise((resolve) => {
        finish = resolve;
      });
      const { run: memoryReviewRun, deps } = reviewRun(OPS, () => slow);
      persistReturns({ ok: true, messageId: 'msg1' });
      const sse = { send: vi.fn(), end: vi.fn(), isEnded: () => false };
      const stage = run('universal', { sse, memoryReviewRun });
      await vi.advanceTimersByTimeAsync(3_000);
      await stage;

      expect(events(sse)).toContain('done');
      expect(events(sse)).not.toContain('memory_changes');
      const persisted = persistAssistantResponse.mock.calls[0]![0] as {
        finalState: { memoryChanges?: unknown };
      };
      expect(persisted.finalState.memoryChanges).toBeUndefined();

      finish([ADDED, REPLACED]);
      await vi.waitFor(() => expect(deps.attachChanges).toHaveBeenCalledWith('msg1', WIRE));
      expect(deps.review.apply).toHaveBeenCalledTimes(1);
      expect(deps.forget).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('a pending plan is applied late, into the saved message', async () => {
    const { run: memoryReviewRun, deps } = reviewRun(null);
    persistReturns({ ok: true, messageId: 'msg1' });
    const sse = { send: vi.fn(), end: vi.fn(), isEnded: () => false };
    await run('universal', { sse, memoryReviewRun });

    expect(events(sse)).not.toContain('memory_changes');
    await vi.waitFor(() => expect(deps.attachChanges).toHaveBeenCalledWith('msg1', WIRE));
    expect(order).toEqual(['persist', 'review-apply']);
  });

  it('writes nothing when no assistant message was saved', async () => {
    const a = reviewRun(null);
    persistReturns({ ok: true, discarded: true });
    await run('universal', { memoryReviewRun: a.run });
    const b = reviewRun(null);
    persistReturns({ ok: false });
    await run('universal', { memoryReviewRun: b.run });
    await new Promise((r) => setTimeout(r, 0));

    expect(a.deps.review.apply).not.toHaveBeenCalled();
    expect(b.deps.review.apply).not.toHaveBeenCalled();
  });

  it('does not apply early for a turn that saves nothing', async () => {
    const { run: memoryReviewRun, deps } = reviewRun(OPS);
    await run('universal', { memoryReviewRun, fullText: '' });
    await new Promise((r) => setTimeout(r, 0));

    expect(deps.review.apply).not.toHaveBeenCalled();
  });
});
