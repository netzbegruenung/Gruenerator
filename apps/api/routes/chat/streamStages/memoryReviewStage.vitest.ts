/**
 * The stream side of „Von selbst merken": the gate starts nothing, a shared
 * chat and a failed review settle as „nothing", and the plan is written only
 * by `applyMemoryReviewAfterPersist` — which the persist stage calls after the
 * answer was saved. What it wrote is announced on that answer.
 */
import { describe, expect, it, vi } from 'vitest';

import { getPostgresInstance } from '../../../database/services/PostgresService.js';

vi.mock('../../../database/services/PostgresService.js', () => ({
  getPostgresInstance: vi.fn(),
}));
vi.mock('../../../services/memory/memoryService.js', () => ({
  memoryService: { replaceAuto: vi.fn() },
  MemoryRejectedError: class extends Error {},
}));
const publishMemoryUpdated = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('../../../services/notifications/notificationPubSub.js', () => ({ publishMemoryUpdated }));
vi.mock('../../../services/ai/generate.js', () => ({ aiObject: vi.fn() }));

import {
  announceMemoryUpdate,
  applyMemoryReviewAfterPersist,
  isAutoEnabled,
  isSharedThread,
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

function deps(over: Partial<MemoryReviewDeps> = {}): MemoryReviewDeps {
  return {
    review: {
      plan: vi.fn(async () => [ADD]),
      apply: vi.fn(async () => [ADDED]),
    },
    isAutoEnabled: vi.fn(async () => true),
    isSharedThread: vi.fn(async () => false),
    countReviewableTurns: vi.fn(async () => 1),
    announce: vi.fn(async () => {}),
    ...over,
  };
}

const gate = (over: Partial<ReviewGate> = {}): ReviewGate => ({
  memoryEnabled: true,
  aiConsent: true,
  temporary: false,
  regenerate: false,
  userTurn: 1,
  platform: 'web',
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
    expect(start(d, { gate: { memoryEnabled: false } })).toBeNull();
    expect(start(d, { threadId: null })).toBeNull();
    expect(d.isSharedThread).not.toHaveBeenCalled();
    expect(d.review.plan).not.toHaveBeenCalled();
  });

  it('plans but never writes on its own', async () => {
    const d = deps();
    await expect(start(d)!.settled).resolves.toEqual([ADD]);
    expect(d.review.apply).not.toHaveBeenCalled();
  });

  it('hands the turn’s cancel signal to the model call', async () => {
    const d = deps();
    const cancel = new AbortController();
    await start(d, { signal: cancel.signal })!.settled;
    expect(vi.mocked(d.review.plan).mock.calls[0]![0].signal).toBe(cancel.signal);
  });

  it('reads nothing while „Von selbst merken" is off', async () => {
    const d = deps({ isAutoEnabled: vi.fn(async () => false) });
    await expect(start(d)!.settled).resolves.toEqual([]);
    expect(d.isAutoEnabled).toHaveBeenCalledWith('u1');
    expect(d.review.plan).not.toHaveBeenCalled();
  });

  it('stays out of a shared thread', async () => {
    const d = deps({ isSharedThread: vi.fn(async (_threadId: string) => true) });
    const run = start(d)!;
    await expect(run.settled).resolves.toEqual([]);
    expect(d.review.plan).not.toHaveBeenCalled();
  });

  it('reads nothing when no turn may be read (chat just kept)', async () => {
    const d = deps({ countReviewableTurns: vi.fn(async () => 0) });
    await expect(start(d)!.settled).resolves.toEqual([]);
    expect(d.countReviewableTurns).toHaveBeenCalledWith('t1', 'u1');
    expect(d.review.plan).not.toHaveBeenCalled();
  });

  it('hands over only the turns that may be read', async () => {
    const d = deps();
    const run = startMemoryReview(
      {
        userId: 'u1',
        threadId: 't1',
        groupId: null,
        messages: [
          { role: 'user', content: 'temporär' },
          { role: 'assistant', content: 'Antwort' },
          { role: 'user', content: 'danach' },
        ],
        lastIsPaste: false,
        gate: gate({ userTurn: 4 }),
      },
      d
    );
    await run!.settled;
    expect(vi.mocked(d.review.plan).mock.calls[0]![0].messages).toEqual([
      { role: 'user', content: 'danach' },
    ]);
  });

  it('settles a failed review as „nothing", never rejects', async () => {
    const d = deps();
    vi.mocked(d.review.plan).mockRejectedValueOnce(new Error('timeout'));
    await expect(start(d)!.settled).resolves.toEqual([]);
  });
});

describe('applyMemoryReviewAfterPersist', () => {
  it('writes the plan into the chat’s scope and thread', async () => {
    const d = deps();
    await applyMemoryReviewAfterPersist(start(d)!, 'msg1');
    expect(d.review.apply).toHaveBeenCalledWith('u1', null, 't1', [ADD]);
    expect(d.announce).toHaveBeenCalledWith('msg1', 'u1');
  });

  it('announces nothing when every operation was skipped', async () => {
    const d = deps();
    vi.mocked(d.review.apply).mockResolvedValueOnce([]);
    await applyMemoryReviewAfterPersist(start(d)!, 'msg1');
    expect(d.announce).not.toHaveBeenCalled();
  });

  it('writes nothing for an empty plan or a failed review', async () => {
    const empty = deps({ review: { plan: vi.fn(async () => []), apply: vi.fn() } });
    await applyMemoryReviewAfterPersist(start(empty)!, 'msg1');
    expect(empty.review.apply).not.toHaveBeenCalled();

    const failed = deps();
    vi.mocked(failed.review.plan).mockRejectedValueOnce(new Error('timeout'));
    await applyMemoryReviewAfterPersist(start(failed)!, 'msg1');
    expect(failed.review.apply).not.toHaveBeenCalled();
  });

  it('never throws when the write fails', async () => {
    const d = deps();
    vi.mocked(d.review.apply).mockRejectedValueOnce(new Error('db down'));
    await expect(applyMemoryReviewAfterPersist(start(d)!, 'msg1')).resolves.toBeUndefined();
  });
});

describe('isAutoEnabled', () => {
  it('reads the profile row; a missing one counts as off', async () => {
    const query = vi.fn(async () => [{ memory_auto_enabled: true }] as unknown[]);
    vi.mocked(getPostgresInstance).mockReturnValue({ query } as unknown as ReturnType<
      typeof getPostgresInstance
    >);
    await expect(isAutoEnabled('u1')).resolves.toBe(true);
    query.mockResolvedValueOnce([]);
    await expect(isAutoEnabled('u1')).resolves.toBe(false);
  });
});

describe('announceMemoryUpdate', () => {
  it('marks the answer for this person before it tells the open tabs', async () => {
    const query = vi.fn(async (_sql: string, _params?: unknown[]) => []);
    vi.mocked(getPostgresInstance).mockReturnValue({ query } as unknown as ReturnType<
      typeof getPostgresInstance
    >);
    await announceMemoryUpdate('msg1', 'u1');
    expect(query.mock.calls[0]![0]).toContain('memoryUpdatedFor');
    expect(query.mock.calls[0]![1]).toEqual(['msg1', 'u1']);
    expect(publishMemoryUpdated).toHaveBeenCalledWith('u1', 'msg1');
    expect(query.mock.invocationCallOrder[0]!).toBeLessThan(
      publishMemoryUpdated.mock.invocationCallOrder[0]!
    );
  });
});

describe('isSharedThread', () => {
  function pg(shared: boolean) {
    const query = vi.fn(async (_sql: string, _params?: unknown[]) => [{ shared }]);
    vi.mocked(getPostgresInstance).mockReturnValue({ query } as unknown as ReturnType<
      typeof getPostgresInstance
    >);
    return query;
  }

  it('counts a project share, a document chat and a link, public or named-person share', async () => {
    const query = pg(true);
    await expect(isSharedThread('t1')).resolves.toBe(true);
    const sql = String(query.mock.calls[0]![0]);
    expect(sql).toContain('group_content_shares');
    expect(sql).toContain('doc_id IS NULL');
    expect(sql).toContain("COALESCE(share_mode, 'private') = 'private'");
    expect(sql).toContain('is_public IS NOT TRUE');
    expect(sql).toContain("COALESCE(permissions, '{}'::jsonb) = '{}'::jsonb");
    expect(sql).toContain('deleted_at IS NULL');
    expect(query.mock.calls[0]![1]).toEqual(['t1', 't1']);
  });

  it('is false for a private thread', async () => {
    pg(false);
    await expect(isSharedThread('t1')).resolves.toBe(false);
  });
});
