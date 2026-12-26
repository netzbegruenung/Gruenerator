import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const service = {
  listOwnEarlyAccess: vi.fn(),
  replaceEarlyAccessRequests: vi.fn(),
  listAllEarlyAccess: vi.fn(),
  setEarlyAccessGranted: vi.fn(),
};
const requireInstanceAdmin = vi.fn();
vi.mock('../../services/earlyAccess/earlyAccess.js', () => service);
vi.mock('../../utils/adminAuthz.js', () => ({ requireInstanceAdmin }));

const req = { user: { id: 'me', email: 'me@example.org' } } as never;
const params = { userId: '6f1c1d1e-8f3a-4c2b-9a51-2b7f0c4d9e10', feature: 'terminumfragen' };
const loadRouter = async () =>
  (await import('./earlyAccessContractRouter.js')).earlyAccessContractRouter;

beforeAll(async () => void (await loadRouter()), 30_000);
beforeEach(() => {
  for (const fn of Object.values(service)) fn.mockReset();
  requireInstanceAdmin.mockReset().mockResolvedValue(true);
});

describe('earlyAccessContractRouter', () => {
  it('replaces the selection of the signed-in person', async () => {
    const entries = [{ feature: 'terminumfragen', status: 'requested' }];
    service.replaceEarlyAccessRequests.mockResolvedValue(entries);
    const router = await loadRouter();
    const res = await router.update({ req, body: { features: ['terminumfragen'] } } as never);
    expect(res).toEqual({ status: 200, body: { entries } });
    expect(service.replaceEarlyAccessRequests).toHaveBeenCalledWith('me', ['terminumfragen']);
  });

  it('refuses the admin side to everybody else and changes nothing', async () => {
    requireInstanceAdmin.mockResolvedValue(false);
    const router = await loadRouter();
    expect((await router.adminList({ req } as never)).status).toBe(403);
    const res = await router.adminSetGranted({ req, params, body: { granted: true } } as never);
    expect(res.status).toBe(403);
    expect(service.listAllEarlyAccess).not.toHaveBeenCalled();
    expect(service.setEarlyAccessGranted).not.toHaveBeenCalled();
  });

  it('grants as the admin, and answers 404 without a request', async () => {
    const router = await loadRouter();
    const grant = () => router.adminSetGranted({ req, params, body: { granted: true } } as never);
    service.setEarlyAccessGranted.mockResolvedValue(true);
    expect(await grant()).toEqual({ status: 200, body: { status: 'granted' } });
    expect(service.setEarlyAccessGranted).toHaveBeenCalledWith(
      params.userId,
      'terminumfragen',
      true,
      'me'
    );
    service.setEarlyAccessGranted.mockResolvedValue(false);
    expect((await grant()).status).toBe(404);
  });
});
