/**
 * „Zuletzt aus den Landesverbänden“: je LV der neueste Post mit Bild. Qdrant ist
 * nachgebaut und liefert wie das echte ab dem neuesten.
 */
import { expect, it, vi } from 'vitest';

const { scroll } = vi.hoisted(() => ({ scroll: vi.fn() }));
vi.mock('../../database/services/QdrantService/index.js', () => ({
  getQdrantInstance: () => ({ init: async () => {}, readClient: () => ({ scroll }) }),
}));

const { loadLvPosts } = await import('./lvPosts.js');

const point = (id: number, landesverband: string, image = true) => ({
  id,
  payload: {
    landesverband,
    source_url: `https://www.instagram.com/p/${id}/`,
    full_text: `Post ${id}`,
    published_at: `2026-12-${31 - id}T08:00:00Z`,
    image_path: image ? `/lv-social/images/${id}.webp` : null,
    source_account: 'gruene',
  },
});

it('nimmt von jedem LV den neuesten Post mit Bild, Fraktionen zählen zu ihrem LV', async () => {
  scroll.mockResolvedValue({
    points: [
      point(1, 'BY'),
      point(2, 'HE', false),
      point(3, 'BY'),
      point(4, 'HE-F'),
      point(5, 'HE'),
      point(6, 'XX'),
    ],
  });
  const { posts } = await loadLvPosts(Date.parse('2026-12-31T12:00:00Z'));
  expect(posts.map((p) => [p.landesverband, p.caption])).toEqual([
    ['Bayern', 'Post 1'],
    ['Hessen', 'Post 4'],
  ]);
  const query = scroll.mock.calls[0]![1];
  expect(query.order_by).toEqual({ key: 'published_at', direction: 'desc' });
  expect(query.filter.must).toContainEqual({
    key: 'published_at',
    range: { gte: '2026-12-01T12:00:00.000Z' },
  });
});
