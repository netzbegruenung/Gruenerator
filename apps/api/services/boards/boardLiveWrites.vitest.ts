import { beforeEach, describe, expect, it, vi } from 'vitest';

const hocuspocusInternal = vi.fn<(...a: unknown[]) => Promise<unknown>>();
const syncCardDueDateMirror = vi.fn<(...a: unknown[]) => Promise<void>>();

vi.mock('../collab/hocuspocusInternal.js', async () => {
  const actual = await vi.importActual<typeof import('../collab/hocuspocusInternal.js')>(
    '../collab/hocuspocusInternal.js'
  );
  return { ...actual, hocuspocusInternal: (...a: unknown[]) => hocuspocusInternal(...a) };
});
vi.mock('./cardDueDateMirror.js', () => ({
  syncCardDueDateMirror: (...a: unknown[]) => syncCardDueDateMirror(...a),
}));
vi.mock('../../database/services/PostgresService/PostgresService.js', () => ({
  getPostgresInstance: () => ({ query: vi.fn() }),
}));

const { HocuspocusInternalError } = await import('../collab/hocuspocusInternal.js');
const { addBoardCards, addWhiteboardNotes, applyBoardLiveOps, updateBoardCard, BoardCardError } =
  await import('./boardLiveWrites.js');

beforeEach(() => {
  hocuspocusInternal.mockReset();
  syncCardDueDateMirror.mockReset();
  syncCardDueDateMirror.mockResolvedValue();
});

describe('addBoardCards', () => {
  it('posts the cards to the live doc and mirrors only dated cards', async () => {
    hocuspocusInternal.mockResolvedValue({ ok: true, added: 2, cardIds: ['c1', 'c2'] });
    const out = await addBoardCards(
      'b1',
      [{ title: 'A', dueDate: '2026-12-24' }, { title: 'B' }],
      'u1'
    );
    expect(out).toEqual({ cardIds: ['c1', 'c2'] });
    expect(hocuspocusInternal).toHaveBeenCalledWith('POST', '/internal/board/b1/rows', {
      rows: [{ title: 'A', dueDate: '2026-12-24' }, { title: 'B' }],
      userId: 'u1',
    });
    expect(syncCardDueDateMirror).toHaveBeenCalledTimes(1);
    expect(syncCardDueDateMirror.mock.calls[0]?.slice(1)).toEqual(['b1', 'c1', '2026-12-24']);
  });

  it('throws without falling back when hocuspocus is down', async () => {
    hocuspocusInternal.mockRejectedValue(new Error('fetch failed'));
    await expect(addBoardCards('b1', [{ title: 'A' }], 'u1')).rejects.toThrow('fetch failed');
    expect(syncCardDueDateMirror).not.toHaveBeenCalled();
  });

  it('turns an uninitialised board into a refusal for the person', async () => {
    hocuspocusInternal.mockRejectedValue(
      new HocuspocusInternalError('POST', '/x', 409, { code: 'BOARD_NOT_INITIALIZED', error: 'x' })
    );
    const err = await addBoardCards('b1', [{ title: 'A' }], 'u1').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(BoardCardError);
    expect((err as InstanceType<typeof BoardCardError>).refusal).toBe(
      'Board b1 nicht gefunden oder ohne Yjs-Dokument.'
    );
  });
});

describe('updateBoardCard', () => {
  it('returns the applied fields and mirrors a changed due date', async () => {
    hocuspocusInternal.mockResolvedValue({
      ok: true,
      applied: ['Fällig'],
      addedAssigneeIds: [],
      assigneeNames: [],
      cardTitle: 'Plakate',
    });
    const out = await updateBoardCard('b1', 'r1', { dueDate: '2026-12-05' });
    expect(out).toEqual({
      ok: true,
      cardId: 'r1',
      applied: ['Fällig'],
      addedAssigneeIds: [],
      assigneeNames: [],
      cardTitle: 'Plakate',
    });
    expect(hocuspocusInternal).toHaveBeenCalledWith('POST', '/internal/board/b1/card', {
      cardId: 'r1',
      changes: { dueDate: '2026-12-05' },
    });
    expect(syncCardDueDateMirror.mock.calls[0]?.slice(1)).toEqual(['b1', 'r1', '2026-12-05']);
  });

  it('does not mirror when the due date was not applied', async () => {
    hocuspocusInternal.mockResolvedValue({
      ok: true,
      applied: [],
      addedAssigneeIds: [],
      assigneeNames: [],
      cardTitle: null,
    });
    await updateBoardCard('b1', 'r1', { dueDate: '2026-12-05' });
    expect(syncCardDueDateMirror).not.toHaveBeenCalled();
  });

  it('passes the refusal of an unknown card through', async () => {
    hocuspocusInternal.mockRejectedValue(
      new HocuspocusInternalError('POST', '/x', 404, {
        code: 'card_not_found',
        error: 'Karte zz nicht auf Board b1 gefunden.',
      })
    );
    const err = await updateBoardCard('b1', 'zz', { title: 'T' }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(BoardCardError);
    expect((err as InstanceType<typeof BoardCardError>).refusal).toBe(
      'Karte zz nicht auf Board b1 gefunden.'
    );
  });

  it('keeps an infrastructure error an error', async () => {
    hocuspocusInternal.mockRejectedValue(
      new HocuspocusInternalError('POST', '/x', 500, { error: 'boom' })
    );
    const err = await updateBoardCard('b1', 'r1', { title: 'T' }).catch((e: unknown) => e);
    expect(err).not.toBeInstanceOf(BoardCardError);
  });
});

describe('applyBoardLiveOps', () => {
  it('posts the ops with the user and answers the notes', async () => {
    hocuspocusInternal.mockResolvedValue({
      ok: true,
      results: [{ op: 'add_column', note: 'Spalte „A" angelegt.', id: 's-a' }],
    });
    const out = await applyBoardLiveOps('b1', [{ op: 'add_column', name: 'A' }], 'u1');
    expect(out).toEqual([{ op: 'add_column', note: 'Spalte „A" angelegt.', id: 's-a' }]);
    expect(hocuspocusInternal).toHaveBeenCalledWith('POST', '/internal/board/b1/ops', {
      ops: [{ op: 'add_column', name: 'A' }],
      userId: 'u1',
    });
  });

  it('turns a refused list into a refusal for the person', async () => {
    hocuspocusInternal.mockRejectedValue(
      new HocuspocusInternalError('POST', '/x', 422, {
        code: 'unknown_card',
        error: 'Karte x nicht gefunden.',
      })
    );
    const err = await applyBoardLiveOps('b1', [{ op: 'add_column', name: 'A' }], 'u1').catch(
      (e: unknown) => e
    );
    expect(err).toBeInstanceOf(BoardCardError);
    expect((err as InstanceType<typeof BoardCardError>).refusal).toBe('Karte x nicht gefunden.');
  });

  it('delete_card clears the due-date mirror of the deleted card', async () => {
    hocuspocusInternal.mockResolvedValue({
      ok: true,
      results: [{ op: 'delete_card', note: 'Karte „A" gelöscht.', id: 'r1' }],
    });
    await applyBoardLiveOps('b1', [{ op: 'delete_card', cardId: 'r1' }], 'u1');
    expect(syncCardDueDateMirror).toHaveBeenCalledWith(expect.anything(), 'b1', 'r1', null);
  });
});

describe('addWhiteboardNotes', () => {
  it('posts the notes to the whiteboard route and answers the ids', async () => {
    hocuspocusInternal.mockResolvedValue({ ok: true, ids: ['n1', 'n2'] });
    const ids = await addWhiteboardNotes('b1', [{ text: 'A' }, { text: 'B', color: 'pink' }]);
    expect(ids).toEqual(['n1', 'n2']);
    expect(hocuspocusInternal).toHaveBeenCalledWith('POST', '/internal/board/b1/whiteboard-notes', {
      notes: [{ text: 'A' }, { text: 'B', color: 'pink' }],
    });
  });

  it('turns a never-opened whiteboard into a refusal for the person', async () => {
    hocuspocusInternal.mockRejectedValue(
      new HocuspocusInternalError('POST', '/x', 422, {
        error: 'Das Whiteboard wurde noch nie geöffnet.',
        code: 'WHITEBOARD_NOT_INITIALIZED',
      })
    );
    const err = await addWhiteboardNotes('b1', [{ text: 'A' }]).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(BoardCardError);
    expect((err as InstanceType<typeof BoardCardError>).refusal).toBe(
      'Das Whiteboard wurde noch nie geöffnet.'
    );
  });
});
