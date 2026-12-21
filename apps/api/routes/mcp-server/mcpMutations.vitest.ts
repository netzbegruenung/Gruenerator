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

const wolke = vi.hoisted(() => ({ listMcpWolkeRoots: vi.fn(), previewWolkeFolder: vi.fn() }));
vi.mock('./wolkeTools.js', () => ({
  listMcpWolkeRoots: wolke.listMcpWolkeRoots,
  NO_MCP_CONNECTION: 'Keine Wolke-Verbindung ist für MCP freigegeben.',
}));
vi.mock('../../services/notebook/notebookWolkeAttach.js', async (orig) => ({
  ...(await orig<typeof import('../../services/notebook/notebookWolkeAttach.js')>()),
  defaultPreviewDeps: () => ({}),
  previewWolkeFolder: wolke.previewWolkeFolder,
}));

vi.mock('../../services/user/ProfileService.js', () => ({
  getProfileService: () => ({ getProfileById: async () => null }),
}));

const groups = vi.hoisted(() => ({ findGroups: vi.fn() }));
vi.mock('../../services/groups/groupQueries.js', () => groups);
const share = vi.hoisted(() => ({ shareDocumentToGroup: vi.fn() }));
vi.mock('../../services/docs/shareDocumentToGroup.js', () => share);

const { addCardDirect, createNotebookMcp, shareBoardToGroupMcp } =
  await import('./mcpMutations.js');

describe('createNotebookMcp with a wolke folder', () => {
  beforeEach(() => vi.clearAllMocks());

  // Ein importierter Ordner ist über notebook_quellen lesbar — ohne diese
  // Schranke wäre der Schalter „Über MCP abrufbar" wirkungslos.
  it('refuses a connection the person did not open for MCP', async () => {
    wolke.listMcpWolkeRoots.mockResolvedValue([{ connectionId: 'freigegeben' }]);
    const result = await createNotebookMcp('u1', {
      name: 'Anträge',
      wolkeFolder: { connectionId: 'privat', path: '/' },
    });
    expect(result).toMatchObject({ error: expect.stringContaining('nicht für MCP freigegeben') });
    expect(wolke.previewWolkeFolder).not.toHaveBeenCalled();
  });

  it('refuses when no connection is open for MCP', async () => {
    wolke.listMcpWolkeRoots.mockResolvedValue([]);
    const result = await createNotebookMcp('u1', { name: 'Anträge', wolkeFolder: { path: '/' } });
    expect(result).toMatchObject({ error: expect.stringContaining('für MCP freigegeben') });
    expect(wolke.previewWolkeFolder).not.toHaveBeenCalled();
  });

  it('previews only against the opened connections', async () => {
    const roots = [{ connectionId: 'freigegeben' }];
    wolke.listMcpWolkeRoots.mockResolvedValue(roots);
    wolke.previewWolkeFolder.mockResolvedValue({ error: 'stop' });
    await createNotebookMcp('u1', { name: 'Anträge', wolkeFolder: { path: '/' } });
    const deps = wolke.previewWolkeFolder.mock.calls[0][1];
    await expect(deps.listRoots('u1')).resolves.toBe(roots);
  });
});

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

describe('shareBoardToGroupMcp', () => {
  beforeEach(() => vi.clearAllMocks());

  it('asks first, then shares with confirm=true', async () => {
    pg.query.mockResolvedValue([
      { title: 'Kampagne', created_by: 'u1', document_subtype: 'boards' },
    ]);
    groups.findGroups.mockResolvedValue([{ id: 'g1', name: 'Klima', role: 'member' }]);
    const ask = await shareBoardToGroupMcp('u1', { boardId: 'b1', groupName: 'Klima' });
    expect(ask).toMatchObject({
      needsConfirmation: true,
      note: expect.stringContaining('share_board'),
    });
    expect(share.shareDocumentToGroup).not.toHaveBeenCalled();

    share.shareDocumentToGroup.mockResolvedValue({ message: 'Board geteilt.', url: '/boards/b1' });
    const done = await shareBoardToGroupMcp('u1', {
      boardId: 'b1',
      groupName: 'Klima',
      permission: 'editor',
      confirm: true,
    });
    expect(done).toEqual({ ok: true, note: 'Board geteilt.' });
    expect(share.shareDocumentToGroup).toHaveBeenCalledWith(
      expect.objectContaining({ docId: 'b1', groupId: 'g1', permissionLevel: 'editor' })
    );
  });

  it('refuses an id that is not a board', async () => {
    pg.query.mockResolvedValue([{ title: 'Doc', created_by: 'u1', document_subtype: 'docs' }]);
    const out = await shareBoardToGroupMcp('u1', {
      boardId: 'd1',
      groupName: 'Klima',
      confirm: true,
    });
    expect(out).toMatchObject({ error: expect.stringContaining('Board nicht gefunden') });
    expect(share.shareDocumentToGroup).not.toHaveBeenCalled();
  });
});
