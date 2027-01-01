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

const recordFriendTurnSignals = vi.fn(async (_a: unknown) => {});
vi.mock('../../../services/friends/friendSignals.js', () => ({
  recordFriendTurnSignals: (a: unknown) => recordFriendTurnSignals(a),
}));

vi.mock('../services/confirmActionService.js', () => ({
  emitConfirmAction: vi.fn(),
  persistedConfirmCards: async (_threadId: string, cards: readonly unknown[]) =>
    cards.map((card) => ({ ...(card as object), status: 'open' })),
}));
vi.mock('../services/createTurn.js', () => ({ buildCreateTurnContext: () => '' }));
vi.mock('../services/threadPersistenceService.js', () => ({
  discardPendingAssistantIfEmpty: vi.fn(async () => {}),
}));

// The real memoryReviewStage runs; only its heavy imports are stubbed. Each
// test builds a run with fake deps.
vi.mock('../../../database/services/PostgresService.js', () => ({
  getPostgresInstance: vi.fn(),
}));
vi.mock('../../../services/memory/memoryService.js', () => ({
  memoryService: { replaceAuto: vi.fn() },
  MemoryRejectedError: class extends Error {},
}));
vi.mock('../../../services/ai/generate.js', () => ({ aiObject: vi.fn() }));
vi.mock('../../../services/notifications/notificationPubSub.js', () => ({
  publishMemoryUpdated: vi.fn(async () => {}),
}));

const { runPersistStage } = await import('./persistStage.js');

function run(intent: string, extra: Record<string, unknown> = {}, agentIdentifier = 'x') {
  const state = {
    intent,
    startTime: Date.now(),
    citations: [],
    agentConfig: { identifier: agentIdentifier },
  };
  return runPersistStage({
    sse: { send: vi.fn(), end: vi.fn(), isEnded: () => false, confirmCards: [] },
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
  const ADDED = { id: 'm1', kind: 'fakt', text: 'Ist Stadträtin.', action: 'added' };

  /** A review run whose plan settles with `settled`. */
  function reviewRun(
    settled: Promise<unknown> = Promise.resolve(OPS),
    apply: () => Promise<unknown> = async () => [ADDED]
  ) {
    const deps = {
      review: {
        plan: vi.fn(),
        apply: vi.fn(async (_u: string, _g: string | null, _t: string, _ops: unknown) => {
          order.push('review-apply');
          return apply();
        }),
      },
      isSharedThread: vi.fn(async (_threadId: string) => false),
      announce: vi.fn(async (_messageId: string, _userId: string) => {}),
    };
    return { run: { userId: 'u1', groupId: null, threadId: 't1', settled, deps }, deps };
  }

  /** The persist outcome for the next call, still recording its order. */
  function persistReturns(outcome: Record<string, unknown>) {
    persistAssistantResponse.mockImplementationOnce(async (_p: { createdDocument?: unknown }) => {
      order.push('persist');
      return outcome as never;
    });
  }

  const events = (sse: { send: ReturnType<typeof vi.fn> }) => sse.send.mock.calls.map((c) => c[0]);

  it('writes only after the message was saved and announces it on that message', async () => {
    const { run: memoryReviewRun, deps } = reviewRun();
    persistReturns({ ok: true, messageId: 'msg1' });
    const sse = { send: vi.fn(), end: vi.fn(), isEnded: () => false, confirmCards: [] };
    await run('universal', { sse, memoryReviewRun });

    await vi.waitFor(() => expect(deps.review.apply).toHaveBeenCalledWith('u1', null, 't1', OPS));
    expect(order).toEqual(['persist', 'review-apply']);
    await vi.waitFor(() => expect(deps.announce).toHaveBeenCalledWith('msg1', 'u1'));
    expect(events(sse)).toContain('done');
    expect(events(sse).some((e) => String(e).startsWith('memory'))).toBe(false);
    const persisted = persistAssistantResponse.mock.calls[0]![0] as {
      finalState: Record<string, unknown>;
    };
    expect(persisted.finalState).not.toHaveProperty('memoryChanges');
  });

  it('writes nothing when the turn was discarded or no message was saved', async () => {
    const a = reviewRun();
    persistReturns({ ok: true, discarded: true });
    await run('universal', { memoryReviewRun: a.run });
    const b = reviewRun();
    persistReturns({ ok: false });
    await run('universal', { memoryReviewRun: b.run });
    await new Promise((r) => setTimeout(r, 0));

    expect(a.deps.review.apply).not.toHaveBeenCalled();
    expect(b.deps.review.apply).not.toHaveBeenCalled();
  });

  it('a review still running holds neither done nor the stream end', async () => {
    let finish: (v: unknown) => void = () => {};
    const pending = new Promise((resolve) => {
      finish = resolve;
    });
    const { run: memoryReviewRun, deps } = reviewRun(pending);
    persistReturns({ ok: true, messageId: 'msg1' });
    const sse = { send: vi.fn(), end: vi.fn(), isEnded: () => false, confirmCards: [] };
    await run('universal', { sse, memoryReviewRun });

    expect(events(sse)).toContain('done');
    expect(sse.end).toHaveBeenCalled();
    expect(deps.review.apply).not.toHaveBeenCalled();

    finish(OPS);
    await vi.waitFor(() => expect(deps.review.apply).toHaveBeenCalledTimes(1));
  });

  it('a failing write never reaches the stream', async () => {
    const { run: memoryReviewRun, deps } = reviewRun(Promise.resolve(OPS), async () => {
      throw new Error('db down');
    });
    persistReturns({ ok: true, messageId: 'msg1' });
    const sse = { send: vi.fn(), end: vi.fn(), isEnded: () => false, confirmCards: [] };
    await expect(run('universal', { sse, memoryReviewRun })).resolves.toEqual({
      status: 200,
      body: undefined,
    });
    await vi.waitFor(() => expect(deps.review.apply).toHaveBeenCalled());
    expect(events(sse)).not.toContain('error');
  });
});

describe('persist stage — Friend-Signale', () => {
  beforeEach(() => recordFriendTurnSignals.mockClear());

  it('records friend signals only after a saved, not discarded answer', async () => {
    const steps = [{ toolCallId: 'c1', toolName: 'edit_sharepic', args: {}, result: {} }];
    const friend = 'gruenerator-friend-social';
    await run('universal', { agenticSteps: steps }, friend);
    expect(recordFriendTurnSignals).not.toHaveBeenCalled(); // kein messageId

    persistAssistantResponse.mockResolvedValueOnce({
      ok: true,
      discarded: true,
      messageId: 'm1',
    } as never);
    await run('universal', { agenticSteps: steps }, friend);
    expect(recordFriendTurnSignals).not.toHaveBeenCalled();

    // Der Client schickt einen anderen Agent; zählt, wer geantwortet hat.
    persistAssistantResponse.mockResolvedValueOnce({ ok: true, messageId: 'm1' } as never);
    await run('universal', { agentId: 'gruenerator-universal', agenticSteps: steps }, friend);
    expect(recordFriendTurnSignals).toHaveBeenCalledTimes(1);
    expect(recordFriendTurnSignals).toHaveBeenCalledWith({
      threadId: 't1',
      userId: 'u1',
      agentId: 'gruenerator-friend-social',
      toolNames: ['edit_sharepic'],
    });
  });
});
