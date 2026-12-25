/**
 * Priorität einer Quelle in einem Notebook: Route, Erhalt beim Ersetzen der
 * Quellenliste und Auslieferung je Dokument.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

import { requireNotebookEdit } from '../../services/notebook/notebookAccess.js';

const mockHelper = vi.hoisted(() => ({
  getNotebookCollection: vi.fn(),
  getCollectionDocuments: vi.fn(),
  getCollectionDocumentsForCollections: vi.fn(),
  getNotebookCollectionBySlugSuffix: vi.fn(),
  getPublicNotebookCollections: vi.fn(),
  isDocumentInCollection: vi.fn(),
  setDocumentPriority: vi.fn(),
  removeDocumentsFromCollection: vi.fn(),
  addDocumentsToCollection: vi.fn(),
  updateNotebookCollection: vi.fn(),
}));
vi.mock('../../database/services/NotebookQdrantHelper.js', () => ({
  NotebookQdrantHelper: function NotebookQdrantHelper() {
    return mockHelper;
  },
}));

const mockPg = vi.hoisted(() => ({
  query: vi.fn(async (_sql: string, _params?: unknown[]): Promise<unknown[]> => []),
}));
vi.mock('../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => mockPg,
}));

const mockAccess = vi.hoisted(() => ({ checkNotebookAccess: vi.fn() }));
vi.mock('../../services/notebook/notebookAccess.js', () => ({
  // The real one reads the collection once and hands it back with the access.
  readNotebookWithAccess: vi.fn(async (id: string, userId: string, preloaded: unknown) => ({
    access: (await mockAccess.checkNotebookAccess(id, userId)) as unknown,
    collection: preloaded ?? ((await mockHelper.getNotebookCollection(id)) as unknown),
  })),
  requireNotebookEdit: vi.fn(),
  requireNotebookOwner: vi.fn(),
  requireNotebookRead: vi.fn(),
}));

vi.mock('../../services/usage/ItemUsageService.js', () => ({
  getUsageMap: vi.fn(async () => new Map()),
}));
vi.mock('../../services/document-services/DocumentSearchService/index.js', () => ({
  getQdrantDocumentService: vi.fn(),
}));
vi.mock('../../services/entityLikes/EntityLikesService.js', () => ({
  getLikeCountsForEntities: vi.fn(async () => new Map()),
  getLikedEntityIdsForUser: vi.fn(),
  likeEntity: vi.fn(),
  unlikeEntity: vi.fn(),
}));
vi.mock('../../services/notifications/NotificationService.js', () => ({
  createNotification: vi.fn(),
}));
vi.mock('../../services/user/ProfileService.js', () => ({ getProfileService: vi.fn() }));

import { notebookCollectionsContractRouter } from './notebookCollectionsContractRouter.js';

const NOTEBOOK_ID = '11111111-2222-3333-4444-555555555555';

type Res = { status: number; body: Record<string, unknown> };
const callSetPriority = (priority: string) =>
  (notebookCollectionsContractRouter.setDocumentPriority as (a: unknown) => Promise<Res>)({
    req: { user: { id: 'user-1' } },
    params: { id: NOTEBOOK_ID, documentId: 'doc-1' },
    body: { priority },
  });

describe('setDocumentPriority', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireNotebookEdit).mockResolvedValue(null as never);
    mockHelper.isDocumentInCollection.mockResolvedValue(true);
  });

  it('PUT priority requires notebook edit rights', async () => {
    vi.mocked(requireNotebookEdit).mockResolvedValue({
      status: 403,
      body: { error: 'forbidden' },
    } as never);
    const res = await callSetPriority('high');
    expect(res.status).toBe(403);
    expect(mockHelper.setDocumentPriority).not.toHaveBeenCalled();
  });

  it('PUT priority 404 when document not linked', async () => {
    mockHelper.isDocumentInCollection.mockResolvedValue(false);
    const res = await callSetPriority('high');
    expect(res.status).toBe(404);
    expect(mockHelper.setDocumentPriority).not.toHaveBeenCalled();
  });

  it('PUT priority writes high', async () => {
    const res = await callSetPriority('high');
    expect(res.status).toBe(200);
    expect(mockHelper.setDocumentPriority).toHaveBeenCalledWith(NOTEBOOK_ID, 'doc-1', 'high');
  });
});

describe('priority survives and travels', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireNotebookEdit).mockResolvedValue(null as never);
    mockAccess.checkNotebookAccess.mockResolvedValue({
      exists: true,
      canRead: true,
      isOwner: true,
    });
    mockHelper.getNotebookCollection.mockResolvedValue({
      id: NOTEBOOK_ID,
      user_id: 'user-1',
      name: 'Wahlkampf',
      share_mode: 'private',
    });
  });

  it('enrichNotebookCollection exposes priority per document', async () => {
    mockHelper.getCollectionDocuments.mockResolvedValue([
      { document_id: 'doc-1', priority: 'high' },
      { document_id: 'doc-2', priority: null },
    ]);
    mockPg.query.mockResolvedValue(
      ['doc-1', 'doc-2'].map((id) => ({
        id,
        title: id,
        page_count: 1,
        created_at: '2026-12-10T00:00:00.000Z',
        source_type: 'upload',
        wolke_share_link_id: null,
        status: 'completed',
        vector_count: 3,
        metadata: {},
      })) as never
    );
    const res = (await (
      notebookCollectionsContractRouter.getCollection as (a: unknown) => Promise<Res>
    )({
      req: { user: { id: 'user-1' }, originalUrl: '/x' },
      params: { slugOrId: NOTEBOOK_ID },
    })) as {
      status: number;
      body: { collection?: { documents: Array<{ id: string; priority?: string | null }> } };
    };
    expect(res.status).toBe(200);
    const byId = Object.fromEntries(
      (res.body.collection?.documents ?? []).map((d) => [d.id, d.priority ?? null])
    );
    expect(byId).toEqual({ 'doc-1': 'high', 'doc-2': null });
  });

  it('replaceDocuments keeps existing priorities', async () => {
    mockHelper.getCollectionDocuments.mockResolvedValue([
      { document_id: 'a', priority: 'high' },
      { document_id: 'gone', priority: 'low' },
    ]);
    // Besitzprüfung der neuen Liste: beide gehören der Person.
    mockPg.query.mockResolvedValue([{ id: 'a' }, { id: 'b' }] as never);
    const res = await (
      notebookCollectionsContractRouter.updateCollection as (a: unknown) => Promise<Res>
    )({
      req: { user: { id: 'user-1' } },
      params: { id: NOTEBOOK_ID },
      body: { name: 'Wahlkampf', document_ids: ['a', 'b'] },
    });
    expect(res.status).toBe(200);
    expect(mockHelper.addDocumentsToCollection).toHaveBeenCalled();
    expect(mockHelper.setDocumentPriority.mock.calls).toEqual([[NOTEBOOK_ID, 'a', 'high']]);
  });
});
