/**
 * `projekt_kontext` und die Projekt-Erstellung von create_document/create_board:
 * Mitgliedschaft entscheidet, ein Nicht-Mitglied sieht nichts, ohne groupId bleibt
 * der alte Weg.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getGroupForMember: vi.fn(),
  findGroups: vi.fn(),
  loadProjectRunContext: vi.fn(),
  mayShareIntoGroup: vi.fn(),
  addGroupShare: vi.fn(),
  runDocGeneration: vi.fn(),
  runBoardGeneration: vi.fn(),
  query: vi.fn(),
  queryOne: vi.fn(),
}));

vi.mock('../../services/groups/groupQueries.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/groups/groupQueries.js')>()),
  getGroupForMember: mocks.getGroupForMember,
  findGroups: mocks.findGroups,
}));
vi.mock('../../services/groups/projectRunContext.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/groups/projectRunContext.js')>()),
  loadProjectRunContext: mocks.loadProjectRunContext,
}));
vi.mock('../../services/groups/createInGroup.js', () => ({
  CREATE_IN_GROUP_FORBIDDEN: 'Du kannst in diesem Projekt nichts anlegen.',
  mayShareIntoGroup: mocks.mayShareIntoGroup,
}));
vi.mock('../../services/groups/groupShareWriter.js', () => ({
  addGroupShare: mocks.addGroupShare,
  GroupShareForbiddenError: class GroupShareForbiddenError extends Error {},
}));
vi.mock('../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({ query: mocks.query, queryOne: mocks.queryOne }),
}));
vi.mock('../../services/notebook/NotebookQAService.js', () => ({
  notebookQAService: { askSingleCollection: vi.fn() },
}));
vi.mock('../../database/services/NotebookQdrantHelper.js', () => ({
  NotebookQdrantHelper: class {},
}));
vi.mock('../../services/user/ProfileService.js', () => ({
  getProfileService: () => ({ getProfileById: vi.fn() }),
}));
vi.mock('../../services/monitor/UmfragenService.js', () => ({ lookupUmfragen: vi.fn() }));
vi.mock('../chat/agents/directSearchExecutors.js', () => ({
  executeDirectSearch: vi.fn(),
  executeDirectExamplesSearch: vi.fn(),
  executeDirectPressemitteilungExamples: vi.fn(),
}));
vi.mock('../chat/services/intentExecutionService.js', () => ({
  runBoardGeneration: mocks.runBoardGeneration,
  runDocGeneration: mocks.runDocGeneration,
}));

const { McpServer } = await import('@modelcontextprotocol/sdk/server/mcp.js');
const { buildAuthenticatedMcpServer } = await import('./serverFactory.js');

type Handler = (args: Record<string, unknown>) => Promise<{
  content: Array<{ text: string }>;
  isError?: boolean;
  structuredContent?: Record<string, unknown>;
}>;

function build(scopes: string[]): Map<string, Handler> {
  const tools = new Map<string, Handler>();
  const spy = vi
    .spyOn(McpServer.prototype, 'registerTool')
    .mockImplementation((name, _config, handler) => {
      tools.set(name as string, handler as unknown as Handler);
      return {} as never;
    });
  try {
    buildAuthenticatedMcpServer({
      userId: 'user-1',
      scopes: new Set(scopes),
      userLocale: 'de-DE',
      req: { app: { locals: {} } } as never,
    });
  } finally {
    spy.mockRestore();
  }
  return tools;
}

const GROUP = { id: 'g1', name: 'Klima-Projekt', description: 'Beschreibung', role: 'member' };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.query.mockResolvedValue([]);
  mocks.queryOne.mockResolvedValue({ is_system: false, share_write_default: true });
  mocks.getGroupForMember.mockResolvedValue(GROUP);
  mocks.mayShareIntoGroup.mockResolvedValue(true);
  mocks.addGroupShare.mockResolvedValue({});
  mocks.runDocGeneration.mockResolvedValue({
    documentId: 'd1',
    title: 'Konzept',
    url: '/office/d1',
  });
  mocks.runBoardGeneration.mockResolvedValue({ boardId: 'b1', title: 'Plan' });
});

describe('projekt_kontext', () => {
  it('is registered only with groups:read', () => {
    expect(build(['groups:read']).has('projekt_kontext')).toBe(true);
    expect(build(['content:read']).has('projekt_kontext')).toBe(false);
  });

  it('refuses a project the user is not a member of and loads nothing', async () => {
    mocks.getGroupForMember.mockResolvedValue(null);
    const result = await build(['groups:read']).get('projekt_kontext')!({ groupId: 'fremd' });
    expect(result.isError).toBe(true);
    expect(mocks.loadProjectRunContext).not.toHaveBeenCalled();
    expect(result.content[0].text).not.toContain('Klima-Projekt');
  });

  it('returns instructions, notebooks, recipes and files without members', async () => {
    mocks.loadProjectRunContext.mockResolvedValue({
      groupId: 'g1',
      projectInstructions: { projectName: 'Klima-Projekt', text: 'Immer duzen.' },
      projectNotebookIds: ['gruene-programme'],
      projectRecipeIds: ['r1'],
      projectRecipesExclusive: false,
      projectFileDocumentIds: ['f1'],
    });
    mocks.query.mockResolvedValueOnce([{ id: 'f1', title: 'Bericht.pdf' }]);
    const result = await build(['groups:read']).get('projekt_kontext')!({ groupId: 'g1' });
    expect(result.isError).toBeUndefined();
    const text = result.content[0].text;
    expect(text).toContain('Immer duzen.');
    expect(text).toContain('gruene-programme');
    expect(text).toContain('Bericht.pdf');
    expect(text).toContain('groupId');
    expect(JSON.stringify(result.structuredContent)).not.toMatch(/member/i);
  });
});

describe('create_document / create_board with a project', () => {
  it('without groupId keeps the old path and shares nothing', async () => {
    const result = await build(['content:write', 'groups:read']).get('create_document')!({
      kind: 'document',
      prompt: 'x',
    });
    expect(result.content[0].text).toMatch(/^Konzept wurde erstellt: /);
    expect(mocks.addGroupShare).not.toHaveBeenCalled();
    expect(mocks.getGroupForMember).not.toHaveBeenCalled();
  });

  it('shares the created document into the project', async () => {
    const result = await build(['content:write', 'groups:read']).get('create_document')!({
      kind: 'document',
      prompt: 'x',
      groupId: 'g1',
    });
    expect(result.content[0].text).toContain('im Projekt „Klima-Projekt"');
    expect(mocks.addGroupShare).toHaveBeenCalledWith(
      expect.objectContaining({
        groupId: 'g1',
        contentType: 'collaborative_documents',
        contentId: 'd1',
      })
    );
  });

  it('maps a missing share right to the user-facing message before generating', async () => {
    mocks.mayShareIntoGroup.mockResolvedValue(false);
    const result = await build(['content:write', 'groups:read']).get('create_document')!({
      kind: 'document',
      prompt: 'x',
      groupId: 'g1',
    });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe('Du kannst in diesem Projekt nichts anlegen.');
    expect(mocks.runDocGeneration).not.toHaveBeenCalled();
  });

  it('keeps the result private and says so when the share is forbidden afterwards', async () => {
    const { GroupShareForbiddenError } = await import('../../services/groups/groupShareWriter.js');
    mocks.addGroupShare.mockRejectedValue(new GroupShareForbiddenError('nein'));
    const result = await build(['content:write', 'groups:read']).get('create_document')!({
      kind: 'document',
      prompt: 'x',
      groupId: 'g1',
    });
    expect(result.isError).toBeUndefined();
    expect(result.content[0].text).toContain('bleibt privat');
  });

  it('refuses a non-member project for create_board without generating', async () => {
    mocks.getGroupForMember.mockResolvedValue(null);
    const result = await build(['content:write', 'groups:read']).get('create_board')!({
      prompt: 'x',
      groupId: 'fremd',
    });
    expect(result.isError).toBe(true);
    expect(mocks.runBoardGeneration).not.toHaveBeenCalled();
  });

  it('shares a created board into the project', async () => {
    mocks.findGroups.mockResolvedValue([GROUP]);
    const result = await build(['content:write', 'groups:read']).get('create_board')!({
      prompt: 'x',
      groupName: 'Klima-Projekt',
    });
    expect(result.content[0].text).toContain('im Projekt „Klima-Projekt"');
    expect(mocks.addGroupShare).toHaveBeenCalledWith(
      expect.objectContaining({ groupId: 'g1', contentId: 'b1' })
    );
  });
});
