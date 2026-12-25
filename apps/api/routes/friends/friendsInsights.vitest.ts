import { beforeEach, describe, expect, it, vi } from 'vitest';

const { isInstanceAdmin, loadReactionRates } = vi.hoisted(() => ({
  isInstanceAdmin: vi.fn(),
  loadReactionRates: vi.fn(),
}));

vi.mock('../../utils/adminAuthz.js', () => ({ isInstanceAdmin }));
// Als wäre Soli für alle offen: ohne Zugang käme vorher 404 (friendsAccess.vitest.ts).
vi.mock('../../services/friends/friendAccess.js', () => ({ canUseFriend: async () => true }));
vi.mock('../../services/friends/reactionRates.js', () => ({ loadReactionRates }));
vi.mock('../../utils/getAuthedUser.js', () => ({
  getAuthedUser: () => ({ id: 'u1', email: 'a@b.de' }),
}));
vi.mock('../../database/services/PostgresService.js', () => ({ getPostgresInstance: vi.fn() }));

import { friendsContractRouter } from './friendsContractRouter.js';

type InsightsArgs = Parameters<typeof friendsContractRouter.insights>[0];
const call = (query: object) => friendsContractRouter.insights({ req: {}, query } as InsightsArgs);

describe('friends.insights', () => {
  beforeEach(() => {
    isInstanceAdmin.mockReset();
    loadReactionRates.mockReset().mockResolvedValue([]);
  });

  it('answers 403 for a non-admin and reads nothing', async () => {
    isInstanceAdmin.mockResolvedValue(false);
    const res = await call({ locale: 'de-DE', days: 60 });
    expect(res.status).toBe(403);
    expect(loadReactionRates).not.toHaveBeenCalled();
  });

  it('passes locale, landesverband and window for an admin', async () => {
    isInstanceAdmin.mockResolvedValue(true);
    const res = await call({ locale: 'de-AT', landesverband: 'HE', days: 30 });
    expect(res.status).toBe(200);
    const q = loadReactionRates.mock.calls[0][0];
    expect(q).toMatchObject({ friendId: 'social', locale: 'de-AT', landesverband: 'HE' });
    const span = (Date.parse(q.until) - Date.parse(q.since)) / 86_400_000;
    expect(span).toBe(30);
  });
});
