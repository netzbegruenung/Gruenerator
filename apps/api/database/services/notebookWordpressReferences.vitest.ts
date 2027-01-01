import { expect, it, vi } from 'vitest';

const { scroll, setPayload } = vi.hoisted(() => ({ scroll: vi.fn(), setPayload: vi.fn() }));

vi.mock('./QdrantService/index.js', () => ({
  getQdrantInstance: () => ({
    init: vi.fn().mockResolvedValue(undefined),
    writeClient: () => ({ scroll, setPayload }),
    collections: { notebook_collections: 'notebook_collections' },
  }),
}));
vi.mock('./PostgresService.js', () => ({ getPostgresInstance: vi.fn() }));
vi.mock('../../services/document-services/DocumentProcessingService/index.js', () => ({
  triggerPendingDocProcessing: vi.fn(),
}));
vi.mock('../../services/mistral/index.js', () => ({ mistralEmbeddingService: {} }));

const { NotebookQdrantHelper } = await import('./NotebookQdrantHelper.js');

it('removes only the disconnected site across all pages of owned notebooks', async () => {
  const removedSite = { websiteId: 'site-1', documentIds: ['doc-1'] };
  const otherSite = { websiteId: 'site-2', documentIds: ['doc-2'] };
  scroll
    .mockResolvedValueOnce({
      points: [{ id: 1, payload: { settings: { wordpress_sites: [removedSite, otherSite] } } }],
      next_page_offset: 2,
    })
    .mockResolvedValueOnce({
      points: [{ id: 2, payload: { settings: { wordpress_sites: [removedSite] } } }],
    });

  await new NotebookQdrantHelper().removeWordpressSiteReferences('user-1', 'site-1');

  expect(scroll.mock.calls.map(([, request]) => request.offset)).toEqual([null, 2]);
  expect(scroll).toHaveBeenCalledWith(
    'notebook_collections',
    expect.objectContaining({
      filter: {
        must: [
          { key: 'user_id', match: { value: 'user-1' } },
          { key: 'settings.wordpress_sites[].websiteId', match: { value: 'site-1' } },
        ],
      },
    })
  );
  expect(setPayload.mock.calls).toEqual([
    [
      'notebook_collections',
      { points: [1], key: 'settings', payload: { wordpress_sites: [otherSite] }, wait: true },
    ],
    [
      'notebook_collections',
      { points: [2], key: 'settings', payload: { wordpress_sites: [] }, wait: true },
    ],
  ]);
});
