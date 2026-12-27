import {
  EARLY_ACCESS_FEATURES,
  type EarlyAccessFeature,
  earlyAccessFeatureSchema,
} from '@gruenerator/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const queryOne = vi.fn();
const isInstanceAdmin = vi.fn();
vi.mock('../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({ queryOne }),
}));
vi.mock('../../utils/adminAuthz.js', () => ({ isInstanceAdmin }));
vi.mock('../notifications/NotificationService.js', () => ({ createNotification: vi.fn() }));

const { requireEarlyAccess } = await import('./earlyAccess.js');

/** Runs the gate for a signed-in person: what it answered, or what it passed on. */
async function pass(feature: EarlyAccessFeature) {
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
  const next = vi.fn();
  const req = { user: { id: 'u-1', email: 'eva@example.org' } };
  await requireEarlyAccess(feature)(req as never, res as never, next);
  return { res, next };
}

beforeEach(() => {
  queryOne.mockReset().mockResolvedValue(null);
  isInstanceAdmin.mockReset().mockResolvedValue(false);
});

describe.each(earlyAccessFeatureSchema.options)('requireEarlyAccess(%s)', (feature) => {
  it('refuses without a grant and names the feature', async () => {
    const { res, next } = await pass(feature);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({
      success: false,
      code: 'FORBIDDEN',
      message: expect.stringContaining(EARLY_ACCESS_FEATURES[feature].title),
    });
    expect(next).not.toHaveBeenCalled();
  });

  it('asks for exactly this feature and lets a granted person in', async () => {
    queryOne.mockResolvedValue({ '?column?': 1 });
    const { next } = await pass(feature);
    expect(next).toHaveBeenCalledWith();
    expect(queryOne.mock.calls[0][1]).toEqual(['u-1', feature]);
  });

  it('lets instance admins in without a grant', async () => {
    isInstanceAdmin.mockResolvedValue(true);
    expect((await pass(feature)).next).toHaveBeenCalledWith();
  });

  it('stays closed when the database fails', async () => {
    const down = new Error('db down');
    queryOne.mockRejectedValue(down);
    expect((await pass(feature)).next).toHaveBeenCalledWith(down);
  });
});
