import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  getGroupForMember: vi.fn(),
  findGroups: vi.fn(),
  hydrateGroupContent: vi.fn(),
  createGroupPost: vi.fn(),
  createShareComment: vi.fn(),
  listShareComments: vi.fn(),
  findViewer: vi.fn(),
  loadProjectTaskBoard: vi.fn(),
  addCardDirect: vi.fn(),
  queryOne: vi.fn(),
}));

vi.mock('../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({ queryOne: m.queryOne }),
}));
vi.mock('../../services/groups/groupQueries.js', () => ({
  getGroupForMember: m.getGroupForMember,
  findGroups: m.findGroups,
}));
vi.mock('../../services/groups/groupContent.js', () => ({
  hydrateGroupContent: m.hydrateGroupContent,
}));
vi.mock('../../services/groups/groupFeed.js', () => ({
  createShareComment: m.createShareComment,
  listShareComments: m.listShareComments,
  findViewer: m.findViewer,
}));
vi.mock('../../services/groups/groupMembership.js', () => ({
  ARCHIVED_PROJECT_READ_ONLY: 'Archiviert.',
}));
vi.mock('../../services/groups/groupPosts.js', () => ({ createGroupPost: m.createGroupPost }));
vi.mock('../../services/groups/projectTaskBoard.js', () => ({
  loadProjectTaskBoard: m.loadProjectTaskBoard,
  formatProjectTaskBoard: (b: { board: { title: string } | null }) => `Board: ${b.board?.title}`,
}));
// The real lookup rule (projectContextTools) over the mocked groupQueries.
vi.mock('./mcpMutations.js', async () => {
  const { resolveMemberProject } = await import('./projectContextTools.js');
  const str = (v: unknown) => (typeof v === 'string' ? v : null);
  return {
    addCardDirect: m.addCardDirect,
    resolveMemberGroup: async (userId: string, args: Record<string, unknown>) => {
      const r = await resolveMemberProject(userId, str(args.groupId), str(args.groupName));
      return 'group' in r ? r.group : null;
    },
  };
});

const { feedMcp, postMcp, commentMcp, aufgabenMcp, aufgabeSetzenMcp } =
  await import('./projectFeedMcp.js');

const GROUP = { id: 'g1', name: 'Klima' };

beforeEach(() => {
  vi.clearAllMocks();
  m.getGroupForMember.mockImplementation(async (id: string) => (id === 'g1' ? GROUP : null));
  m.queryOne.mockResolvedValue({ display_name: 'Ada', first_name: 'Ada' });
});

describe('non-member', () => {
  const calls = [
    ['feed', (a: Record<string, unknown>) => feedMcp('u', a)],
    ['post', (a: Record<string, unknown>) => postMcp('u', { ...a, body: 'x', confirm: true })],
    [
      'comment',
      (a: Record<string, unknown>) =>
        commentMcp('u', { ...a, body: 'x', shareId: 's', confirm: true }),
    ],
    ['aufgaben', (a: Record<string, unknown>) => aufgabenMcp('u', a)],
    [
      'aufgabe_setzen',
      (a: Record<string, unknown>) => aufgabeSetzenMcp('u', { ...a, title: 't', confirm: true }),
    ],
  ] as const;

  it.each(calls)('%s: error, no data, no write', async (_name, run) => {
    const result = await run({ groupId: 'fremd' });
    expect(result).toEqual({ error: expect.stringContaining('kein Mitglied') });
    expect(m.hydrateGroupContent).not.toHaveBeenCalled();
    expect(m.createGroupPost).not.toHaveBeenCalled();
    expect(m.createShareComment).not.toHaveBeenCalled();
    expect(m.loadProjectTaskBoard).not.toHaveBeenCalled();
    expect(m.addCardDirect).not.toHaveBeenCalled();
  });

  it('ignores a public group found by name where the person has no role', async () => {
    m.findGroups.mockResolvedValue([{ id: 'g1', name: 'Klima', role: '' }]);
    expect(await feedMcp('u', { groupName: 'Klima' })).toHaveProperty('error');
  });
});

describe('feed', () => {
  it('lists pinned first with comment counts and shareId', async () => {
    m.hydrateGroupContent.mockResolvedValue({
      group_posts: [
        {
          id: 'p1',
          body: 'Hallo Welt',
          shared_by_name: 'Bea',
          shared_at: '2026-12-02T10:00:00Z',
          share: { shareId: 's1', commentCount: 2, pinnedAt: null, note: null },
        },
      ],
      documents: [
        {
          id: 'd1',
          title: 'Plan',
          shared_at: '2026-12-01T10:00:00Z',
          share: { shareId: 's2', commentCount: 0, pinnedAt: '2026-12-01T11:00:00Z', note: null },
        },
      ],
    });
    const result = (await feedMcp('u', { groupId: 'g1' })) as { note: string };
    expect(result.note.indexOf('Plan')).toBeLessThan(result.note.indexOf('Hallo Welt'));
    expect(result.note).toContain('2 Kommentare');
    expect(result.note).toContain('shareId=s1');
    expect(result.note).toContain('von Bea');
  });

  it('reads comments with shareId and maps a service refusal', async () => {
    m.listShareComments.mockResolvedValue({ status: 404, message: 'Beitrag nicht gefunden.' });
    expect(await feedMcp('u', { groupId: 'g1', shareId: 'x' })).toEqual({
      error: 'Beitrag nicht gefunden.',
    });
  });
});

describe('post', () => {
  it('does not write without confirm', async () => {
    const result = await postMcp('u', { groupId: 'g1', body: 'Moin' });
    expect(result).toHaveProperty('needsConfirmation', true);
    expect(m.createGroupPost).not.toHaveBeenCalled();
  });

  it('writes a text post with confirm', async () => {
    m.createGroupPost.mockResolvedValue({ status: 201, data: { postId: 'p', shareId: 's' } });
    const result = await postMcp('u', { groupId: 'g1', body: ' Moin ', confirm: true });
    expect(result).toHaveProperty('ok', true);
    expect(m.createGroupPost).toHaveBeenCalledWith({
      groupId: 'g1',
      userId: 'u',
      authorName: 'Ada',
      body: 'Moin',
      files: [],
    });
  });

  it('maps forbidden to a German message instead of throwing', async () => {
    m.createGroupPost.mockResolvedValue({
      status: 403,
      message: 'In diesem Projekt können nur Admins Beiträge schreiben.',
    });
    expect(await postMcp('u', { groupId: 'g1', body: 'x', confirm: true })).toEqual({
      error: 'In diesem Projekt können nur Admins Beiträge schreiben.',
    });
  });

  it('maps a thrown service error to a German message', async () => {
    m.createGroupPost.mockRejectedValue(new Error('connection refused at 10.0.0.1'));
    const result = await postMcp('u', { groupId: 'g1', body: 'x', confirm: true });
    expect(result).toEqual({ error: expect.stringContaining('fehlgeschlagen') });
    expect(JSON.stringify(result)).not.toContain('10.0.0.1');
  });
});

describe('comment', () => {
  it('needs confirm, then calls the service with the parent', async () => {
    expect(await commentMcp('u', { groupId: 'g1', shareId: 's', body: 'ok' })).toHaveProperty(
      'needsConfirmation',
      true
    );
    expect(m.createShareComment).not.toHaveBeenCalled();

    m.createShareComment.mockResolvedValue({ status: 201, data: {} });
    await commentMcp('u', {
      groupId: 'g1',
      shareId: 's',
      body: 'ok',
      parentId: 'c',
      confirm: true,
    });
    expect(m.createShareComment).toHaveBeenCalledWith(
      expect.objectContaining({ shareId: 's', parentId: 'c', body: 'ok', authorName: 'Ada' })
    );
  });

  it('maps a 403 to its message', async () => {
    m.createShareComment.mockResolvedValue({ status: 403, message: 'Projekt ist archiviert.' });
    expect(
      await commentMcp('u', { groupId: 'g1', shareId: 's', body: 'ok', confirm: true })
    ).toEqual({ error: 'Projekt ist archiviert.' });
  });
});

describe('aufgaben', () => {
  it('reports a project without a board', async () => {
    m.loadProjectTaskBoard.mockResolvedValue({ board: null, tasks: [], openCount: 0 });
    const result = (await aufgabenMcp('u', { groupId: 'g1' })) as { note: string };
    expect(result.note).toContain('kein Aufgaben-Board');
  });

  it('aufgabe_setzen adds a card only with confirm', async () => {
    m.loadProjectTaskBoard.mockResolvedValue({ board: { id: 'b1', title: 'To-dos' } });
    m.addCardDirect.mockResolvedValue({ ok: true, note: 'Karte angelegt' });
    expect(await aufgabeSetzenMcp('u', { groupId: 'g1', title: 'Flyer' })).toHaveProperty(
      'needsConfirmation',
      true
    );
    expect(m.addCardDirect).not.toHaveBeenCalled();
    await aufgabeSetzenMcp('u', {
      groupId: 'g1',
      title: 'Flyer',
      dueDate: '2026-12-20',
      confirm: true,
    });
    expect(m.addCardDirect).toHaveBeenCalledWith('u', {
      boardId: 'b1',
      title: 'Flyer',
      dueDate: '2026-12-20',
    });
  });

  it('aufgabe_setzen refuses an archived project before touching the board', async () => {
    m.findViewer.mockResolvedValue({ isArchived: true });
    const out = await aufgabeSetzenMcp('u', { groupId: 'g1', title: 'Flyer', confirm: true });
    expect(out).toEqual({ error: 'Archiviert.' });
    expect(m.loadProjectTaskBoard).not.toHaveBeenCalled();
    expect(m.addCardDirect).not.toHaveBeenCalled();
  });
});
