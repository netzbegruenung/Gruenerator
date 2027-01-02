import {
  EARLY_ACCESS_FEATURES,
  type EarlyAccessFeature,
  earlyAccessFeatureSchema,
} from '@gruenerator/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const query = vi.fn();
vi.mock('../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({ query }),
}));
vi.mock('../notifications/NotificationService.js', () => ({ createNotification: vi.fn() }));
// The stage rule itself; the code gate is tested in `mailInboxIngest.db.vitest.ts`.
vi.mock('../mailInbox/adminOnlyGate.js', () => ({ MAIL_INBOX_ADMIN_ONLY: false }));

const { requireEarlyAccess } = await import('./earlyAccess.js');

/** What the database says about the person. */
const row = (over: object) => [
  { id: 'u-1', email: null, is_admin: false, stage: 'next', is_granted: false, ...over },
];

/** Runs the gate for a signed-in person: what it answered, or what it passed on. */
async function pass(feature: EarlyAccessFeature) {
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
  const next = vi.fn();
  const req = { user: { id: 'u-1', email: 'eva@example.org' } };
  await requireEarlyAccess(feature)(req as never, res as never, next);
  return { res, next };
}

beforeEach(() => {
  query.mockReset().mockResolvedValue(row({}));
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
    query.mockResolvedValue(row({ is_granted: true }));
    const { next } = await pass(feature);
    expect(next).toHaveBeenCalledWith();
    expect(query.mock.calls[0][1].slice(0, 2)).toEqual([['u-1'], [feature]]);
  });

  it('lets instance admins in without a grant', async () => {
    query.mockResolvedValue(row({ stage: 'admins', is_admin: true }));
    expect((await pass(feature)).next).toHaveBeenCalledWith();
  });

  it('follows the stage: open to all, or to admins only despite a grant', async () => {
    query.mockResolvedValue(row({ stage: 'all' }));
    expect((await pass(feature)).next).toHaveBeenCalledWith();
    query.mockResolvedValue(row({ stage: 'admins', is_granted: true }));
    expect((await pass(feature)).next).not.toHaveBeenCalled();
  });

  it('refuses an account that is gone', async () => {
    query.mockResolvedValue([]);
    expect((await pass(feature)).next).not.toHaveBeenCalled();
  });

  it('stays closed when the database fails', async () => {
    const down = new Error('db down');
    query.mockRejectedValue(down);
    expect((await pass(feature)).next).toHaveBeenCalledWith(down);
  });
});
