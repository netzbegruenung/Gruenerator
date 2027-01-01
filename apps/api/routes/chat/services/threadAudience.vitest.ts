import { beforeEach, describe, expect, it, vi } from 'vitest';

const isSharedThread = vi.hoisted(() => vi.fn());
vi.mock('../streamStages/memoryReviewStage.js', () => ({ isSharedThread }));

const { othersMayReadThread } = await import('./threadAudience.js');

beforeEach(() => {
  vi.clearAllMocks();
});

// Which chats count is checked against PostgreSQL in chatHistorySource.db.vitest.ts.
describe('othersMayReadThread', () => {
  it.each([true, false])('passes on what isSharedThread says: %s', async (shared) => {
    isSharedThread.mockResolvedValue(shared);
    expect(await othersMayReadThread('t1')).toBe(shared);
  });

  it('counts what it cannot read', async () => {
    isSharedThread.mockRejectedValue(new Error('down'));
    expect(await othersMayReadThread('t1')).toBe(true);
  });
});
