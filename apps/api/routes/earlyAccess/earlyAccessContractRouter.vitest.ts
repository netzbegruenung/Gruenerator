import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const service = {
  getOwnEarlyAccess: vi.fn(),
  replaceEarlyAccessRequests: vi.fn(),
  listAllEarlyAccess: vi.fn(),
  setEarlyAccessGranted: vi.fn(),
  listFeatureStages: vi.fn(),
  setFeatureStage: vi.fn(),
};
const requireInstanceAdmin = vi.fn();
vi.mock('../../services/earlyAccess/earlyAccess.js', () => service);
vi.mock('../../utils/adminAuthz.js', () => ({ requireInstanceAdmin }));

const req = { user: { id: 'me', email: 'me@example.org' } } as never;
const params = { userId: '6f1c1d1e-8f3a-4c2b-9a51-2b7f0c4d9e10', feature: 'kalender' };
const loadRouter = async () =>
  (await import('./earlyAccessContractRouter.js')).earlyAccessContractRouter;

beforeAll(async () => void (await loadRouter()), 30_000);
beforeEach(() => {
  for (const fn of Object.values(service)) fn.mockReset();
  requireInstanceAdmin.mockReset().mockResolvedValue(true);
});

describe('earlyAccessContractRouter', () => {
  it('replaces the selection of the signed-in person', async () => {
    const own = {
      entries: [{ feature: 'kalender', status: 'requested' }],
      offered: ['kalender', 'meetings'],
    };
    service.replaceEarlyAccessRequests.mockResolvedValue(own);
    const router = await loadRouter();
    const res = await router.update({ req, body: { features: ['kalender'] } } as never);
    expect(res).toEqual({ status: 200, body: own });
    expect(service.replaceEarlyAccessRequests).toHaveBeenCalledWith('me', ['kalender']);
  });

  it('takes requests from admins only, but tells everybody what they may use', async () => {
    requireInstanceAdmin.mockResolvedValue(false);
    const own = { entries: [{ feature: 'kalender', status: 'granted' }], offered: [] };
    service.getOwnEarlyAccess.mockResolvedValue(own);
    const router = await loadRouter();
    const res = await router.update({ req, body: { features: ['kalender'] } } as never);
    expect(res.status).toBe(403);
    expect(service.replaceEarlyAccessRequests).not.toHaveBeenCalled();
    expect(await router.list({ req } as never)).toEqual({ status: 200, body: own });
  });

  it('refuses the admin side to everybody else and changes nothing', async () => {
    requireInstanceAdmin.mockResolvedValue(false);
    const router = await loadRouter();
    expect((await router.adminList({ req } as never)).status).toBe(403);
    const res = await router.adminSetGranted({ req, params, body: { granted: true } } as never);
    expect(res.status).toBe(403);
    const stage = { country: 'de-AT', stage: 'all' };
    expect((await router.adminSetStage({ req, params, body: stage } as never)).status).toBe(403);
    expect(service.setFeatureStage).not.toHaveBeenCalled();
    expect(service.listAllEarlyAccess).not.toHaveBeenCalled();
    expect(service.setEarlyAccessGranted).not.toHaveBeenCalled();
  });

  it('sets a stage for one country and says who that let in', async () => {
    service.setFeatureStage.mockResolvedValue(3);
    const router = await loadRouter();
    const body = { country: 'de-AT', stage: 'all' };
    expect(await router.adminSetStage({ req, params, body } as never)).toEqual({
      status: 200,
      body: { unlocked: 3 },
    });
    expect(service.setFeatureStage).toHaveBeenCalledWith('kalender', 'de-AT', 'all', 'me');
  });

  it('grants as the admin, and answers 404 without a request', async () => {
    const router = await loadRouter();
    const grant = () => router.adminSetGranted({ req, params, body: { granted: true } } as never);
    service.setEarlyAccessGranted.mockResolvedValue(true);
    expect(await grant()).toEqual({ status: 200, body: { status: 'granted' } });
    expect(service.setEarlyAccessGranted).toHaveBeenCalledWith(
      params.userId,
      'kalender',
      true,
      'me'
    );
    service.setEarlyAccessGranted.mockResolvedValue(false);
    expect((await grant()).status).toBe(404);
  });
});
