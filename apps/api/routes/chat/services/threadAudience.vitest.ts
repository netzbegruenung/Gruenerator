import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ query: vi.fn(), isSharedThread: vi.fn() }));
vi.mock('../../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({ query: db.query }),
}));
vi.mock('../streamStages/memoryReviewStage.js', () => ({ isSharedThread: db.isSharedThread }));

const { othersMayReadThread } = await import('./threadAudience.js');

beforeEach(() => {
  vi.clearAllMocks();
  db.query.mockResolvedValue([{ doc_id: null }]);
  db.isSharedThread.mockResolvedValue(false);
});

describe('othersMayReadThread', () => {
  it('leaves a private chat private', async () => {
    expect(await othersMayReadThread('t1')).toBe(false);
  });

  it('counts the chat of a document or board, shared or not yet', async () => {
    db.query.mockResolvedValue([{ doc_id: 'd1' }]);
    expect(await othersMayReadThread('t1')).toBe(true);
  });

  it('counts a shared chat', async () => {
    db.isSharedThread.mockResolvedValue(true);
    expect(await othersMayReadThread('t1')).toBe(true);
  });

  it('counts what it cannot read', async () => {
    db.query.mockResolvedValue([]);
    expect(await othersMayReadThread('t1')).toBe(true);
    db.query.mockRejectedValue(new Error('down'));
    expect(await othersMayReadThread('t1')).toBe(true);
  });
});
