import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { applyCompaction } from './contextPruningService.js';

import type * as Compaction from './compactionService.js';

// ─── Mock compactionService ────────────────────────────────────────────────

const mockCountMessagesAfter =
  vi.fn<(...a: Parameters<typeof Compaction.countMessagesAfter>) => Promise<number | null>>();
const mockGetCompactionState = vi.fn<
  (...a: Parameters<typeof Compaction.getCompactionState>) => Promise<{
    summary: string | null;
    compactedUpToMessageId: string | null;
    compactionUpdatedAt: Date | null;
  }>
>();
const mockNeedsCompaction =
  vi.fn<(...a: Parameters<typeof Compaction.needsCompaction>) => boolean>();
const mockGenerateCompactionSummary =
  vi.fn<
    (...a: Parameters<typeof Compaction.generateCompactionSummary>) => Promise<string | null>
  >();
const mockGetThreadMessages =
  vi.fn<(...a: Parameters<typeof Compaction.getThreadMessages>) => Promise<any[]>>();
const mockPrepareMessagesWithCompaction = vi.fn();

vi.mock('./compactionService.js', () => ({
  countMessagesAfter: (...args: Parameters<typeof Compaction.countMessagesAfter>) =>
    mockCountMessagesAfter(...args),
  getCompactionState: (...args: Parameters<typeof Compaction.getCompactionState>) =>
    mockGetCompactionState(...args),
  needsCompaction: (...args: Parameters<typeof Compaction.needsCompaction>) =>
    mockNeedsCompaction(...args),
  generateCompactionSummary: (...args: Parameters<typeof Compaction.generateCompactionSummary>) =>
    mockGenerateCompactionSummary(...args),
  getThreadMessages: (...args: Parameters<typeof Compaction.getThreadMessages>) =>
    mockGetThreadMessages(...args),
  prepareMessagesWithCompaction: (...args: any[]) => mockPrepareMessagesWithCompaction(...args),
}));

vi.mock('./messageHelpers.js', () => ({
  toTokenCounterMessage: (m: any) => m,
  getPruningBudget: (_window?: number, systemTokens = 0) => 4000 - systemTokens,
}));

vi.mock('../../../utils/logger.js', () => ({
  createLogger: () => ({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  }),
}));

// ─── Helpers ───────────────────────────────────────────────────────────────

// Module-level state (compactionInProgress, lastCompactionTime) persists across tests.
// Use unique thread IDs to avoid cross-test interference.
let nextId = 0;
function tid() {
  return `thread-${++nextId}`;
}

function setupMocks(opts: { needsCompaction?: boolean; summary?: string | null } = {}) {
  mockCountMessagesAfter.mockResolvedValue(1);
  mockGetCompactionState.mockResolvedValue({
    summary: opts.summary ?? null,
    compactedUpToMessageId: opts.summary ? 'cut' : null,
    compactionUpdatedAt: null,
  });
  mockNeedsCompaction.mockReturnValue(opts.needsCompaction ?? true);
  mockGenerateCompactionSummary.mockResolvedValue(null);
  mockGetThreadMessages.mockResolvedValue([]);
  mockPrepareMessagesWithCompaction.mockImplementation(
    (messages: unknown[], _state: unknown, systemMessage: string) => ({ messages, systemMessage })
  );
}

// ─── Tests ─────────────────────────────────────────────────────────────────

describe('applyCompaction – concurrency guard & cooldown', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('triggers compaction when threshold met and no guard active', async () => {
    setupMocks({ needsCompaction: true });
    const id = tid();

    await applyCompaction(id, [], 'system msg');

    expect(mockGenerateCompactionSummary).toHaveBeenCalledTimes(1);
  });

  it('does NOT trigger compaction when needsCompaction returns false', async () => {
    setupMocks({ needsCompaction: false });
    const id = tid();

    await applyCompaction(id, [], 'system msg');

    expect(mockGenerateCompactionSummary).not.toHaveBeenCalled();
  });

  it('does NOT trigger concurrent compaction for same thread', async () => {
    const id = tid();

    // Make compaction hang until we resolve it
    let resolveCompaction!: () => void;
    const hangingPromise = new Promise<string | null>((r) => {
      resolveCompaction = () => r(null);
    });

    setupMocks({ needsCompaction: true });
    mockGenerateCompactionSummary.mockReturnValue(hangingPromise);

    // First call — starts compaction (hangs)
    await applyCompaction(id, [], 'system msg');

    // Second call — compaction still in-progress, guard blocks
    await applyCompaction(id, [], 'system msg');

    expect(mockGenerateCompactionSummary).toHaveBeenCalledTimes(1);

    resolveCompaction();
    await vi.advanceTimersByTimeAsync(0);
  });

  it('allows compaction for different threads concurrently', async () => {
    const idA = tid();
    const idB = tid();

    let resolveA!: () => void;
    let resolveB!: () => void;
    const promiseA = new Promise<string | null>((r) => {
      resolveA = () => r(null);
    });
    const promiseB = new Promise<string | null>((r) => {
      resolveB = () => r(null);
    });

    setupMocks({ needsCompaction: true });

    let callCount = 0;
    mockGenerateCompactionSummary.mockImplementation(() => {
      callCount++;
      return callCount === 1 ? promiseA : promiseB;
    });

    await applyCompaction(idA, [], 'system msg');
    await applyCompaction(idB, [], 'system msg');

    expect(mockGenerateCompactionSummary).toHaveBeenCalledTimes(2);

    resolveA();
    resolveB();
    await vi.advanceTimersByTimeAsync(0);
  });

  it('enforces cooldown after successful compaction', async () => {
    setupMocks({ needsCompaction: true });
    const id = tid();

    // First call — triggers compaction
    await applyCompaction(id, [], 'system msg');
    // Flush .then() that sets lastCompactionTime
    await vi.advanceTimersByTimeAsync(0);

    expect(mockGenerateCompactionSummary).toHaveBeenCalledTimes(1);

    // Second call immediately — cooldown blocks
    await applyCompaction(id, [], 'system msg');
    expect(mockGenerateCompactionSummary).toHaveBeenCalledTimes(1);

    // Advance past cooldown (60s)
    await vi.advanceTimersByTimeAsync(60_001);

    // Third call — cooldown expired, should trigger again
    await applyCompaction(id, [], 'system msg');
    await vi.advanceTimersByTimeAsync(0);

    expect(mockGenerateCompactionSummary).toHaveBeenCalledTimes(2);
  });

  it('returns original systemMessage when no summary exists', async () => {
    setupMocks({ needsCompaction: false, summary: null });
    const id = tid();

    const result = await applyCompaction(id, [], 'my system prompt');

    expect(result.systemMessage).toBe('my system prompt');
  });

  it('returns compacted systemMessage AND the shortened message list when summary exists', async () => {
    setupMocks({ needsCompaction: false, summary: 'Previous conversation summary...' });
    const recent = [{ role: 'user', content: 'recent turn' }];
    mockPrepareMessagesWithCompaction.mockReturnValue({
      systemMessage: 'augmented system prompt with summary',
      messages: recent,
    });
    const id = tid();
    const full = [
      { role: 'user', content: 'old turn' },
      { role: 'assistant', content: 'old reply' },
      ...recent,
    ];

    const result = await applyCompaction(id, full, 'my system prompt');

    expect(result.systemMessage).toBe('augmented system prompt with summary');
    // The summary REPLACES the turns it covers — sending both would only add tokens.
    expect(result.messages).toEqual(recent);
    // Originals, not TokenCounter-flattened copies (those drop images/tool parts).
    expect(mockPrepareMessagesWithCompaction).toHaveBeenCalledWith(
      full,
      expect.anything(),
      'my system prompt',
      1,
      undefined
    );
  });

  it('handles compaction error gracefully and returns original systemMessage + messages', async () => {
    mockGetCompactionState.mockRejectedValue(new Error('DB connection failed'));
    const id = tid();
    const msgs = [{ role: 'user', content: 'unchanged' }];

    const result = await applyCompaction(id, msgs, 'my system prompt');

    expect(result.systemMessage).toBe('my system prompt');
    expect(result.messages).toEqual(msgs);
  });

  it('cleans up in-progress guard even when compaction fails', async () => {
    const id = tid();

    setupMocks({ needsCompaction: true });
    mockGenerateCompactionSummary.mockRejectedValueOnce(new Error('LLM timeout'));

    // First call — triggers compaction which fails
    await applyCompaction(id, [], 'system msg');
    await vi.advanceTimersByTimeAsync(0); // flush .finally()

    expect(mockGenerateCompactionSummary).toHaveBeenCalledTimes(1);

    // Failed compaction does NOT set lastCompactionTime — retry should work immediately
    mockGenerateCompactionSummary.mockResolvedValueOnce(null);
    await applyCompaction(id, [], 'system msg');

    expect(mockGenerateCompactionSummary).toHaveBeenCalledTimes(2);
  });

  it('releases the in-progress guard when reading the thread fails', async () => {
    const id = tid();

    setupMocks({ needsCompaction: true });
    mockGetThreadMessages.mockRejectedValueOnce(new Error('connection reset'));

    await applyCompaction(id, [], 'system msg');
    await vi.advanceTimersByTimeAsync(0);

    expect(mockGenerateCompactionSummary).not.toHaveBeenCalled();

    // A failed read used to leave the thread in the guard for the life of the
    // worker: no later turn could compact it again.
    await applyCompaction(id, [], 'system msg');
    await vi.advanceTimersByTimeAsync(0);

    expect(mockGenerateCompactionSummary).toHaveBeenCalledTimes(1);
  });

  it('keeps the existing summary for this turn when that read fails', async () => {
    setupMocks({ needsCompaction: true, summary: 'Earlier summary' });
    mockPrepareMessagesWithCompaction.mockReturnValue({
      systemMessage: 'system msg with summary',
      messages: [],
    });
    mockGetThreadMessages.mockRejectedValueOnce(new Error('connection reset'));

    const result = await applyCompaction(tid(), [{ role: 'user', content: 'x' }], 'system msg');
    await vi.advanceTimersByTimeAsync(0);

    // The read only feeds the NEXT summary; it must not cost this turn the one it has.
    expect(result.systemMessage).toBe('system msg with summary');
  });
});

describe('applyCompaction – what the trigger measures', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('measures only the rows after the summary, so a summarised thread stops re-triggering', async () => {
    setupMocks({ summary: 'S' });
    const tail = [{ role: 'user', content: 'neu' }];
    mockPrepareMessagesWithCompaction.mockReturnValue({ systemMessage: 'S', messages: tail });
    const long = Array.from({ length: 120 }, () => ({ role: 'user', content: 'x'.repeat(400) }));

    await applyCompaction(tid(), long, 'sys', 128_000);

    // TokenCounter: 3 chars / 4 → 1 + 10 per message — the 120-message history is not counted.
    expect(mockNeedsCompaction).toHaveBeenCalledWith(11, 128_000);
  });

  it('hands the previous summary over, but not a stale one', async () => {
    setupMocks({ summary: 'S', needsCompaction: true });
    await applyCompaction(tid(), [], 'sys', 128_000);
    expect(mockGenerateCompactionSummary.mock.calls[0][3]).toMatchObject({ summary: 'S' });

    vi.clearAllMocks();
    setupMocks({ summary: 'S', needsCompaction: true });
    mockCountMessagesAfter.mockResolvedValue(null);
    await applyCompaction(tid(), [], 'sys', 128_000);
    expect(mockGenerateCompactionSummary.mock.calls[0][3]).toBeNull();
    expect(mockPrepareMessagesWithCompaction.mock.calls[0][3]).toBeNull();
  });
});

// ─── pruneMessages: suffix-window behavior (long-thread mechanism) ─────────

describe('pruneMessages – suffix window', () => {
  // Documents the load-bearing (and risky) current behavior: pruning keeps a
  // recent-message suffix only. A scope-establishing first turn (mention token,
  // created artifact) is silently dropped once the window slides past it. If a
  // pinning mechanism is ever added, these expectations must change.
  const big = (role: 'user' | 'assistant', chars: number, tag: string) => ({
    role,
    content: `${tag} ${'x'.repeat(chars)}`,
  });

  it('keeps all messages when under budget', async () => {
    const { pruneMessages } = await import('./contextPruningService.js');
    const msgs = [big('user', 100, 'm0'), big('assistant', 100, 'm1'), big('user', 100, 'm2')];
    expect(pruneMessages(msgs as any)).toHaveLength(3);
  });

  it('drops the oldest (scope-establishing) messages first when over budget', async () => {
    const { pruneMessages } = await import('./contextPruningService.js');
    // Mocked MAX_CONTEXT_TOKENS=4000, response reserve 1000 → ~3000 available.
    // Each message ≈ 4000/4 + 10 = 1010 tokens → only the last 2 survive.
    const msgs = [
      big('user', 4000, 'scope-establishing-mention'),
      big('assistant', 4000, 'm1'),
      big('user', 4000, 'm2'),
      big('assistant', 4000, 'm3'),
      big('user', 4000, 'probe'),
    ];
    const pruned = pruneMessages(msgs as any);
    expect(pruned).toHaveLength(2);
    expect(String(pruned[0].content)).toContain('m3');
    expect(String(pruned[1].content)).toContain('probe');
    // The turn that established scope is gone — the exact long-thread hazard.
    expect(pruned.some((m) => String(m.content).includes('scope-establishing'))).toBe(false);
  });

  it('keeps the newest message, not the whole history, when nothing fits', async () => {
    const { pruneMessages } = await import('./contextPruningService.js');
    const msgs = [big('user', 3000, 'm0'), big('assistant', 3000, 'm1'), big('user', 20_000, 'q')];
    const pruned = pruneMessages(msgs as any);
    expect(pruned).toHaveLength(1);
    expect(String(pruned[0].content)).toContain('q');
  });

  it('counts the system message against the budget (#4204)', async () => {
    const { pruneMessages } = await import('./contextPruningService.js');
    const msgs = [big('user', 3000, 'm0'), big('assistant', 3000, 'm1'), big('user', 3000, 'm2')];
    expect(pruneMessages(msgs as any, 128_000)).toHaveLength(3);
    const beside = pruneMessages(msgs as any, 128_000, 's'.repeat(8000));
    expect(beside.length).toBeLessThan(3);
    expect(String(beside.at(-1)?.content)).toContain('m2');
  });
});
