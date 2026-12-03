/**
 * The stream side of „Von selbst merken": the gate starts nothing, a team chat
 * and a failed review settle as „nothing", and the late path writes only into
 * a saved message — or takes its adds back when the row cannot carry them.
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../database/services/PostgresService.js', () => ({
  getPostgresInstance: vi.fn(),
}));
vi.mock('../../../services/memory/memoryService.js', () => ({
  memoryService: { remove: vi.fn() },
  MemoryRejectedError: class extends Error {},
}));
vi.mock('../../../services/ai/generate.js', () => ({ aiObject: vi.fn() }));

import {
  applyMemoryReviewLate,
  applyMemoryReviewNow,
  startMemoryReview,
  type MemoryReviewDeps,
} from './memoryReviewStage.js';

import type { ReviewGate, ReviewOp } from '../../../services/memory/memoryReview.js';

const ADD: ReviewOp = { action: 'add', kind: 'fakt', text: 'Ist Stadträtin.' };
const ADDED = {
  id: 'n1',
  kind: 'fakt' as const,
  text: 'Ist Stadträtin.',
  action: 'added' as const,
};
const REPLACED = { id: 'o1', kind: 'fakt' as const, text: 'Neu.', action: 'replaced' as const };

function deps(over: Partial<MemoryReviewDeps> = {}): MemoryReviewDeps {
  return {
    review: {
      plan: vi.fn(async () => [ADD]),
      apply: vi.fn(async () => [ADDED, REPLACED]),
    },
    isSharedThread: vi.fn(async () => false),
    attachChanges: vi.fn(async () => true),
    forget: vi.fn(async () => true),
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

const start = (d: MemoryReviewDeps, over: { threadId?: string; gate?: Partial<ReviewGate> } = {}) =>
  startMemoryReview(
    {
      userId: 'u1',
      threadId: 'threadId' in over ? over.threadId : 't1',
      groupId: null,
      messages: [{ role: 'user', content: 'Ich bin Stadträtin.' }],
      lastIsPaste: false,
      gate: gate(over.gate),
    },
    d
  );

describe('startMemoryReview', () => {
  it('starts nothing when the gate is closed or there is no thread', () => {
    const d = deps();
    expect(start(d, { gate: { autoEnabled: false } })).toBeNull();
    expect(start(d, { threadId: undefined })).toBeNull();
    expect(d.isSharedThread).not.toHaveBeenCalled();
    expect(d.review.plan).not.toHaveBeenCalled();
  });

  it('plans and exposes the plan once settled', async () => {
    const run = start(deps())!;
    expect(run.ready()).toBeNull();
    await expect(run.settled).resolves.toEqual([ADD]);
    expect(run.ready()).toEqual([ADD]);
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
    const run = start(d)!;
    await expect(applyMemoryReviewNow(run, [ADD])).resolves.toEqual([]);
  });
});

describe('applyMemoryReviewLate', () => {
  it('writes and attaches the changes to the saved message', async () => {
    const d = deps();
    await applyMemoryReviewLate(start(d)!, 'msg1');
    expect(d.review.apply).toHaveBeenCalledWith('u1', null, 't1', [ADD]);
    expect(d.attachChanges).toHaveBeenCalledWith('msg1', [ADDED, REPLACED]);
    expect(d.forget).not.toHaveBeenCalled();
  });

  it('writes nothing for an empty plan', async () => {
    const d = deps({ review: { plan: vi.fn(async () => []), apply: vi.fn() } });
    await applyMemoryReviewLate(start(d)!, 'msg1');
    expect(d.review.apply).not.toHaveBeenCalled();
    expect(d.attachChanges).not.toHaveBeenCalled();
  });

  it('takes the adds back when the message cannot carry the chip', async () => {
    const d = deps({ attachChanges: vi.fn(async () => Promise.reject(new Error('gone'))) });
    await applyMemoryReviewLate(start(d)!, 'msg1');
    expect(d.forget).toHaveBeenCalledTimes(1);
    expect(d.forget).toHaveBeenCalledWith('u1', 'n1');
  });
});
