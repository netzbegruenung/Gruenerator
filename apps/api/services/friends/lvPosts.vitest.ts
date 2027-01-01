/**
 * Die Kachel „Zuletzt aus deinem Landesverband“: welcher LV gelesen wird und
 * was ohne LV herauskommt. Der Filter läuft hier gegen ein nachgebautes
 * `scroll`, die Auswahl der Posts ist die echte.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { scroll, getFriendPrefs, loadUserRoles } = vi.hoisted(() => ({
  scroll: vi.fn(),
  getFriendPrefs: vi.fn(),
  loadUserRoles: vi.fn(),
}));

vi.mock('./friendPrefs.js', () => ({ getFriendPrefs }));
vi.mock('../roles/userRoles.js', () => ({ loadUserRoles }));
vi.mock('../../database/services/QdrantService/index.js', () => ({
  getQdrantInstance: () => ({ init: async () => {}, readClient: () => ({ scroll }) }),
}));

const { loadLvPosts } = await import('./lvPosts.js');

const point = (id: number, day: number) => ({
  id,
  payload: {
    source_url: `https://www.instagram.com/p/${id}/`,
    full_text: `Post ${id}`,
    published_at: `2026-12-${day}T08:00:00Z`,
    image_path: `/lv-social/images/${id}.webp`,
    source_account: 'gruene_by',
  },
});

describe('loadLvPosts', () => {
  beforeEach(() => {
    scroll.mockReset().mockResolvedValue({
      points: [point(1, 10), point(2, 31), point(3, 20), point(4, 25)],
      next_page_offset: null,
    });
    getFriendPrefs.mockReset().mockResolvedValue({ landesverband: 'BY' });
    loadUserRoles.mockReset().mockResolvedValue([]);
  });

  it('liefert die drei neuesten Instagram-Posts des gewählten LV', async () => {
    const result = await loadLvPosts('u1');
    expect(result.status).toBe('ok');
    expect(result.landesverband).toBe('Bayern');
    expect(result.posts.map((p) => p.caption)).toEqual(['Post 2', 'Post 4', 'Post 3']);
    expect(scroll.mock.calls[0]?.[0]).toBe('landesverbaende_documents');
    expect(scroll.mock.calls[0]?.[1].filter.must).toEqual(
      expect.arrayContaining([
        { key: 'landesverband', match: { any: ['BY', 'BY-F'] } },
        { key: 'content_type', match: { value: 'instagram' } },
        { key: 'chunk_index', match: { value: 0 } },
      ])
    );
  });

  it('sagt `unset`, wenn weder Wahl noch Rolle einen LV nennen', async () => {
    getFriendPrefs.mockResolvedValue({ landesverband: null });
    expect(await loadLvPosts('u1')).toEqual({ status: 'unset', landesverband: null, posts: [] });
    expect(scroll).not.toHaveBeenCalled();
  });

  it('sagt `off`, wenn die Person „Keiner“ gewählt hat', async () => {
    getFriendPrefs.mockResolvedValue({ landesverband: 'none' });
    expect(await loadLvPosts('u1')).toEqual({ status: 'off', landesverband: null, posts: [] });
    expect(scroll).not.toHaveBeenCalled();
  });
});
