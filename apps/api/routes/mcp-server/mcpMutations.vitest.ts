import { beforeEach, describe, expect, it, vi } from 'vitest';

const pg = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock('../../database/services/PostgresService.js', () => ({ getPostgresInstance: () => pg }));
const access = vi.hoisted(() => ({ hasWriteAccess: vi.fn() }));
vi.mock('../chat/confirmController.js', () => access);
const live = vi.hoisted(() => {
  class BoardCardError extends Error {
    constructor(readonly refusal: string) {
      super(refusal);
    }
  }
  return { BoardCardError, addBoardCards: vi.fn() };
});
vi.mock('../../services/boards/boardLiveWrites.js', () => live);

const { addCardDirect } = await import('./mcpMutations.js');

describe('addCardDirect', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    pg.query.mockResolvedValue([{ title: 'Wahlkampf', created_by: 'u1' }]);
    access.hasWriteAccess.mockResolvedValue(true);
  });

  it('writes the card through the live doc', async () => {
    live.addBoardCards.mockResolvedValue({ cardIds: ['c1'] });
    const result = await addCardDirect('u1', { boardId: 'b1', title: 'Flyer', status: 'Offen' });
    expect(live.addBoardCards).toHaveBeenCalledWith(
      'b1',
      [{ title: 'Flyer', status: 'Offen' }],
      'u1'
    );
    expect(result).toMatchObject({ ok: true });
  });

  it('answers a curated refusal as an error, not a throw', async () => {
    live.addBoardCards.mockRejectedValue(
      new live.BoardCardError('Board b1 nicht gefunden oder ohne Yjs-Dokument.')
    );
    await expect(addCardDirect('u1', { boardId: 'b1', title: 'Flyer' })).resolves.toEqual({
      error: 'Board b1 nicht gefunden oder ohne Yjs-Dokument.',
    });
  });

  it('lets an unreachable Hocuspocus throw', async () => {
    live.addBoardCards.mockRejectedValue(new Error('fetch failed'));
    await expect(addCardDirect('u1', { boardId: 'b1', title: 'Flyer' })).rejects.toThrow(
      'fetch failed'
    );
  });
});
