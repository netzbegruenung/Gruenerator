/**
 * MCP `groups`: search (read scope) and add_text (content:write, two-step confirm).
 * Services are mocked; the test drives the registered tool handler.
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';

const getGroupForMember = vi.fn();
const findGroups = vi.fn();
const hydrateGroupContent = vi.fn();
const searchScopedDocuments = vi.fn();
const mayShareIntoGroup = vi.fn();
const addTextToGroup = vi.fn();

vi.mock('../../services/groups/groupQueries.js', () => ({
  getGroupForMember: (...a: unknown[]) => getGroupForMember(...a),
  findGroups: (...a: unknown[]) => findGroups(...a),
  listUserGroups: vi.fn(),
  countGroupContent: vi.fn(),
}));
vi.mock('../../services/groups/groupContent.js', () => ({
  hydrateGroupContent: (...a: unknown[]) => hydrateGroupContent(...a),
  shareContentToGroup: vi.fn(),
}));
vi.mock('../../services/groups/createInGroup.js', () => ({
  mayShareIntoGroup: (...a: unknown[]) => mayShareIntoGroup(...a),
  addTextToGroup: (...a: unknown[]) => addTextToGroup(...a),
}));
vi.mock('../../agents/langgraph/ChatGraph/nodes/agentNotebookScope.js', () => ({
  searchScopedDocuments: (...a: unknown[]) => searchScopedDocuments(...a),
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
  runBoardGeneration: vi.fn(),
  runDocGeneration: vi.fn(),
}));

vi.mock('../exports/pageConstants.js', () => ({}));

const { McpServer } = await import('@modelcontextprotocol/server');
const { buildAuthenticatedMcpServer } = await import('./serverFactory.js');

type Handler = (args: Record<string, unknown>) => Promise<{
  content: { text: string }[];
  isError?: boolean;
}>;

function buildGroupsTool(
  scopes: string[],
  tool: 'groups' | 'groups_write' = 'groups'
): { handler: Handler; actions: string[] } {
  let captured: { handler: Handler; actions: string[] } | null = null;
  const spies = [
    vi.spyOn(McpServer.prototype, 'registerTool').mockImplementation(((
      name: string,
      config: { inputSchema: { action: { options: string[] } } },
      handler: Handler
    ) => {
      if (name === tool) {
        captured = { handler, actions: config.inputSchema.action.options };
      }
      return {} as never;
    }) as never),
    vi.spyOn(McpServer.prototype, 'registerPrompt').mockImplementation(() => ({}) as never),
    vi.spyOn(McpServer.prototype, 'registerResource').mockImplementation(() => ({}) as never),
  ];
  try {
    buildAuthenticatedMcpServer({
      userId: 'user-1',
      scopes: new Set(scopes),
      userLocale: 'de-DE',
      req: { app: { locals: {} } } as never,
    });
  } finally {
    spies.forEach((s) => s.mockRestore());
  }
  if (!captured) throw new Error(`${tool} tool not registered`);
  return captured;
}

const GROUP = { id: 'g1', name: 'Wahlkampf', slug_suffix: 'abc123', role: 'member' };

beforeEach(() => {
  vi.clearAllMocks();
  getGroupForMember.mockImplementation(async (id: string) => (id === 'g1' ? GROUP : null));
  findGroups.mockResolvedValue([]);
  mayShareIntoGroup.mockResolvedValue(true);
  hydrateGroupContent.mockResolvedValue({
    documents: [{ id: 'd1' }],
    collaborative_documents: [{ id: 'c1' }],
  });
  searchScopedDocuments.mockResolvedValue([
    { title: 'Plan', content: 'Auszug', documentId: 'd1', source: 'document:d1' },
  ]);
  addTextToGroup.mockResolvedValue({ id: 'new' });
});

describe('MCP groups search', () => {
  it('searches the scope of a member project', async () => {
    const { handler } = buildGroupsTool(['groups:read', 'content:read']);
    const res = await handler({ action: 'search', groupId: 'g1', query: 'Plan' });
    expect(res.isError).toBeUndefined();
    expect(res.content[0].text).toContain('Plan');
    expect(searchScopedDocuments).toHaveBeenCalledWith({
      query: 'Plan',
      userId: 'user-1',
      documentIds: ['d1', 'c1'],
    });
  });

  it('answers "nicht gefunden" for a non-member without searching', async () => {
    const { handler } = buildGroupsTool(['groups:read', 'content:read']);
    const res = await handler({ action: 'search', groupId: 'fremd', query: 'Plan' });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain('nicht gefunden');
    expect(hydrateGroupContent).not.toHaveBeenCalled();
    expect(searchScopedDocuments).not.toHaveBeenCalled();
  });
});

describe('MCP groups add_text', () => {
  const args = { action: 'add_text', groupId: 'g1', title: 'Notiz', text: 'Inhalt' };

  it('asks first and writes nothing without confirm', async () => {
    const { handler } = buildGroupsTool(['groups:read', 'content:write'], 'groups_write');
    const res = await handler(args);
    expect(res.content[0].text).toContain('Bestätigung erforderlich');
    expect(addTextToGroup).not.toHaveBeenCalled();
  });

  it('writes with confirm=true', async () => {
    const { handler, actions } = buildGroupsTool(['groups:read', 'content:write'], 'groups_write');
    const res = await handler({ ...args, confirm: true });
    expect(res.isError).toBeUndefined();
    expect(addTextToGroup).toHaveBeenCalledWith({
      userId: 'user-1',
      groupId: 'g1',
      title: 'Notiz',
      content: 'Inhalt',
    });
    expect(actions).toContain('add_text');
  });

  it('is absent without content:write', () => {
    expect(() => buildGroupsTool(['groups:read'], 'groups_write')).toThrow('not registered');
    expect(buildGroupsTool(['groups:read', 'groups:write'], 'groups_write').actions).not.toContain(
      'add_text'
    );
    expect(buildGroupsTool(['groups:read', 'content:write']).actions).not.toContain('add_text');
  });
});
