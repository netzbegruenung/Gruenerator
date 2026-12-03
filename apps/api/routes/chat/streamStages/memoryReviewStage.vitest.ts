/**
 * The stream side of „Von selbst merken": the gate starts nothing, a team chat
 * and a failed review settle as „nothing", and nothing stays in the memory
 * without a saved message that carries its chip — adds are forgotten and
 * replaces get their previous text back.
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../database/services/PostgresService.js', () => ({
  getPostgresInstance: vi.fn(),
}));
vi.mock('../../../services/memory/memoryService.js', () => ({
  memoryService: { remove: vi.fn(), replaceAuto: vi.fn() },
  MemoryRejectedError: class extends Error {},
}));
vi.mock('../../../services/ai/generate.js', () => ({ aiObject: vi.fn() }));

import {
  applyMemoryReviewLate,
  applyMemoryReviewNow,
  rollbackMemoryChanges,
  settleMemoryChanges,
  startMemoryReview,
  withinEarlyLimit,
  type MemoryReviewDeps,
} from './memoryReviewStage.js';

import type { ReviewGate, ReviewOp } from '../../../services/memory/memoryReview.js';

const ADD: ReviewOp = { action: 'add', kind: 'fakt', text: 'Ist Stadträtin.' };
const ADDED = {
  id: 'n1',
  kind: 'fakt' as const,
  text: 'Ist Stadträtin.',
  action: 'added' as const,
  previousText: null,
};
const REPLACED = {
  id: 'o1',
  kind: 'fakt' as const,
  text: 'Neu.',
  action: 'replaced' as const,
  previousText: 'Alt.',
};
const WIRE_ADDED = { id: 'n1', kind: 'fakt', text: 'Ist Stadträtin.', action: 'added' };
const WIRE_REPLACED = { id: 'o1', kind: 'fakt', text: 'Neu.', action: 'replaced' };

function deps(over: Partial<MemoryReviewDeps> = {}): MemoryReviewDeps {
  return {
    review: {
      plan: vi.fn(async () => [ADD]),
      apply: vi.fn(async () => [ADDED, REPLACED]),
    },
    isSharedThread: vi.fn(async () => false),
    attachChanges: vi.fn(async () => true),
    forget: vi.fn(async () => true),
    restore: vi.fn(async () => null),
    ...over,
  };
}

const gate = (over: Partial<ReviewGate> = {}): ReviewGate => ({
  memoryEnabled: true,
  autoEnabled: true,
  aiConsent: true,
  temporary: false,
  regenerate: false,
  userTurn: 1,
  ...over,
});

const start = (
  d: MemoryReviewDeps,
  over: { threadId?: string | null; gate?: Partial<ReviewGate>; signal?: AbortSignal } = {}
) =>
  startMemoryReview(
    {
      userId: 'u1',
      threadId: 'threadId' in over ? (over.threadId ?? undefined) : 't1',
      groupId: null,
      messages: [{ role: 'user', content: 'Ich bin Stadträtin.' }],
      lastIsPaste: false,
      gate: gate(over.gate),
      ...(over.signal && { signal: over.signal }),
    },
    d
  );

describe('startMemoryReview', () => {
  it('starts nothing when the gate is closed or there is no thread', () => {
    const d = deps();
    expect(start(d, { gate: { autoEnabled: false } })).toBeNull();
    expect(start(d, { threadId: null })).toBeNull();
    expect(d.isSharedThread).not.toHaveBeenCalled();
    expect(d.review.plan).not.toHaveBeenCalled();
  });

  it('plans and exposes the plan once settled', async () => {
    const run = start(deps())!;
    expect(run.ready()).toBeNull();
    await expect(run.settled).resolves.toEqual([ADD]);
    expect(run.ready()).toEqual([ADD]);
  });

  it('hands the turn’s cancel signal to the model call', async () => {
    const d = deps();
    const cancel = new AbortController();
    await start(d, { signal: cancel.signal })!.settled;
    expect(vi.mocked(d.review.plan).mock.calls[0]![0].signal).toBe(cancel.signal);
  });

  it('stays out of a thread shared into a project', async () => {
    const d = deps({ isSharedThread: vi.fn(async () => true) });
    const run = start(d)!;
    await expect(run.settled).resolves.toEqual([]);
    expect(d.review.plan).not.toHaveBeenCalled();
  });

  it('settles a failed review as „nothing", never rejects', async () => {
    const d = deps();
    vi.mocked(d.review.plan).mockRejectedValueOnce(new Error('timeout'));
    await expect(start(d)!.settled).resolves.toEqual([]);
  });
});

describe('applyMemoryReviewNow', () => {
  it('returns [] when the write fails', async () => {
    const d = deps();
    vi.mocked(d.review.apply).mockRejectedValueOnce(new Error('db down'));
    await expect(applyMemoryReviewNow(start(d)!, [ADD])).resolves.toEqual([]);
  });
});

describe('withinEarlyLimit', () => {
  it('returns the result in time, null when the apply is slower', async () => {
    await expect(withinEarlyLimit(Promise.resolve([ADDED]), 50)).resolves.toEqual([ADDED]);
    const never = new Promise<never>(() => {});
    await expect(withinEarlyLimit(never, 10)).resolves.toBeNull();
  });
});

describe('applyMemoryReviewLate', () => {
  it('writes and attaches the changes, in wire form, to the saved message', async () => {
    const d = deps();
    await applyMemoryReviewLate(start(d)!, 'msg1');
    expect(d.review.apply).toHaveBeenCalledWith('u1', null, 't1', [ADD]);
    expect(d.attachChanges).toHaveBeenCalledWith('msg1', [WIRE_ADDED, WIRE_REPLACED]);
    expect(d.forget).not.toHaveBeenCalled();
    expect(d.restore).not.toHaveBeenCalled();
  });

  it('writes nothing for an empty plan', async () => {
    const d = deps({ review: { plan: vi.fn(async () => []), apply: vi.fn() } });
    await applyMemoryReviewLate(start(d)!, 'msg1');
    expect(d.review.apply).not.toHaveBeenCalled();
    expect(d.attachChanges).not.toHaveBeenCalled();
  });

  it('rolls back when attaching fails: add forgotten, replace restored', async () => {
    const d = deps({ attachChanges: vi.fn(async () => Promise.reject(new Error('gone'))) });
    await applyMemoryReviewLate(start(d)!, 'msg1');
    expect(d.forget).toHaveBeenCalledTimes(1);
    expect(d.forget).toHaveBeenCalledWith('u1', 'n1');
    expect(d.restore).toHaveBeenCalledWith('u1', 'o1', 'Alt.', null);
  });

  it('rolls back the same way when the row is gone', async () => {
    const d = deps({ attachChanges: vi.fn(async () => false) });
    await applyMemoryReviewLate(start(d)!, 'msg1');
    expect(d.forget).toHaveBeenCalledWith('u1', 'n1');
    expect(d.restore).toHaveBeenCalledWith('u1', 'o1', 'Alt.', null);
  });
});

describe('settleMemoryChanges', () => {
  it('rolls back an applied change when no message was saved', async () => {
    const d = deps();
    await settleMemoryChanges(start(d)!, null, Promise.resolve([ADDED, REPLACED]));
    expect(d.attachChanges).not.toHaveBeenCalled();
    expect(d.forget).toHaveBeenCalledWith('u1', 'n1');
    expect(d.restore).toHaveBeenCalledWith('u1', 'o1', 'Alt.', null);
  });

  it('attaches to the saved message when there is one', async () => {
    const d = deps();
    await settleMemoryChanges(start(d)!, 'msg1', Promise.resolve([ADDED]));
    expect(d.attachChanges).toHaveBeenCalledWith('msg1', [WIRE_ADDED]);
    expect(d.forget).not.toHaveBeenCalled();
  });
});

describe('rollbackMemoryChanges', () => {
  it('keeps going past a failed undo and skips a replace without previous text', async () => {
    const d = deps({ forget: vi.fn(async () => Promise.reject(new Error('db'))) });
    await rollbackMemoryChanges(start(d)!, [
      ADDED,
      { ...REPLACED, previousText: null },
      { ...REPLACED, id: 'o2' },
    ]);
    expect(d.restore).toHaveBeenCalledTimes(1);
    expect(d.restore).toHaveBeenCalledWith('u1', 'o2', 'Alt.', null);
  });
});
