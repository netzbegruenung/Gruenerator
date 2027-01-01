import { beforeEach, describe, expect, it, vi } from 'vitest';

const { isInstanceAdmin, loadSharepicGallery, loadSharepicTrends } = vi.hoisted(() => ({
  isInstanceAdmin: vi.fn(),
  loadSharepicGallery: vi.fn(),
  loadSharepicTrends: vi.fn(),
}));

vi.mock('../../utils/adminAuthz.js', () => ({ isInstanceAdmin }));
// Als wäre Soli für alle offen: ohne Zugang käme vorher 404 (friendsAccess.vitest.ts).
vi.mock('../../services/friends/friendAccess.js', () => ({ canUseFriend: async () => true }));
vi.mock('../../services/friends/friendSharepicLog.js', () => ({
  loadSharepicGallery,
  loadSharepicTrends,
}));
vi.mock('../../utils/getAuthedUser.js', () => ({
  getAuthedUser: () => ({ id: 'u1', email: 'a@b.de' }),
}));
vi.mock('../../database/services/PostgresService.js', () => ({ getPostgresInstance: vi.fn() }));

import { friendsContractRouter } from './friendsContractRouter.js';

type GalleryArgs = Parameters<typeof friendsContractRouter.sharepics>[0];
type TrendArgs = Parameters<typeof friendsContractRouter.sharepicTrends>[0];
const gallery = (query: object) =>
  friendsContractRouter.sharepics({ req: {}, query } as GalleryArgs);
const trends = (query: object) =>
  friendsContractRouter.sharepicTrends({ req: {}, query } as TrendArgs);

describe('friends.sharepics', () => {
  beforeEach(() => {
    isInstanceAdmin.mockReset();
    loadSharepicGallery.mockReset().mockResolvedValue({ items: [], nextCursor: null });
    loadSharepicTrends.mockReset().mockResolvedValue([]);
  });

  it('answers 403 for a non-admin and reads nothing', async () => {
    isInstanceAdmin.mockResolvedValue(false);
    expect((await gallery({ days: 60 })).status).toBe(403);
    expect((await trends({ locale: 'de-DE', days: 60, dimension: 'topic' })).status).toBe(403);
    expect(loadSharepicGallery).not.toHaveBeenCalled();
    expect(loadSharepicTrends).not.toHaveBeenCalled();
  });

  it('passes the filters and the cursor for an admin', async () => {
    isInstanceAdmin.mockResolvedValue(true);
    expect(
      (await gallery({ days: 30, locale: 'de-AT', topic: 'klima', cursor: 'abc' })).status
    ).toBe(200);
    expect(loadSharepicGallery).toHaveBeenCalledWith({
      locale: 'de-AT',
      landesverband: null,
      topic: 'klima',
      days: 30,
      cursor: 'abc',
    });
  });

  it('wraps the trend rows and never carries a person', async () => {
    isInstanceAdmin.mockResolvedValue(true);
    loadSharepicTrends.mockResolvedValue([
      { week: '2026-12-07', value: 'klima', drafts: 6, people: 5, reactionRate: 0.5 },
    ]);
    const res = await trends({
      locale: 'de-DE',
      days: 60,
      dimension: 'item_type',
      landesverband: 'HE',
    });
    expect(res.status).toBe(200);
    expect(loadSharepicTrends).toHaveBeenCalledWith({
      locale: 'de-DE',
      landesverband: 'HE',
      days: 60,
      dimension: 'item_type',
    });
    expect(JSON.stringify(res.body)).not.toMatch(/user_?id|name/i);
  });
});
