/** Kommentare auf Boards und Designs: eine Zugriffsentscheidung für beide Arten. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { query, checkBoardAccess, isVorlageSnapshotCanvas } = vi.hoisted(() => ({
  query: vi.fn(),
  checkBoardAccess: vi.fn(),
  isVorlageSnapshotCanvas: vi.fn(),
}));

vi.mock('../../database/services/PostgresService/PostgresService.js', () => ({
  getPostgresInstance: () => ({ query }),
}));
vi.mock('./boardAccess.js', () => ({ checkBoardAccess }));
vi.mock('../canvas/canvasRepository.js', () => ({ isVorlageSnapshotCanvas }));

const { checkCommentAccess } = await import('./commentAccess.js');

const canvas = (over: Record<string, unknown> = {}) => ({
  id: 'canvas-1',
  title: 'Plakat',
  created_by: 'owner',
  permissions: null,
  is_public: false,
  share_mode: 'private',
  share_permission: null,
  ...over,
});

function givenCanvas(row: Record<string, unknown> | null) {
  query.mockImplementation(async (sql: string) =>
    sql.includes("document_subtype = 'canvas'") && row ? [row] : []
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  checkBoardAccess.mockResolvedValue({
    hasAccess: false,
    boardTitle: null,
    createdBy: null,
    canEdit: false,
  });
  isVorlageSnapshotCanvas.mockResolvedValue(false);
});

describe('checkCommentAccess', () => {
  it('leaves a board to the board check, a refusal included', async () => {
    checkBoardAccess.mockResolvedValue({
      hasAccess: false,
      boardTitle: 'B',
      createdBy: 'owner',
      canEdit: false,
    });
    expect(await checkCommentAccess('b1', 'u1')).toMatchObject({ kind: 'board', hasAccess: false });
    expect(query).not.toHaveBeenCalled();
  });

  it.each([
    ['the owner', 'owner', {}, true, true],
    ['an editor', 'u1', { permissions: { u1: { level: 'editor' } } }, true, true],
    ['a viewer', 'u1', { permissions: { u1: { level: 'viewer' } } }, true, false],
    ['a stranger', 'u1', {}, false, false],
  ])('design: %s', async (_who, userId, over, hasAccess, canEdit) => {
    givenCanvas(canvas(over));
    expect(await checkCommentAccess('canvas-1', userId)).toEqual({
      kind: 'canvas',
      hasAccess,
      canEdit,
      boardTitle: 'Plakat',
      createdBy: 'owner',
    });
  });

  it('refuses the frozen snapshot behind a Vorlage, even to its owner', async () => {
    givenCanvas(canvas());
    isVorlageSnapshotCanvas.mockResolvedValue(true);
    expect(await checkCommentAccess('canvas-1', 'owner')).toMatchObject({
      hasAccess: false,
      createdBy: null,
    });
  });

  it('knows neither board nor design', async () => {
    givenCanvas(null);
    expect(await checkCommentAccess('x', 'u1')).toMatchObject({
      hasAccess: false,
      createdBy: null,
    });
  });
});
