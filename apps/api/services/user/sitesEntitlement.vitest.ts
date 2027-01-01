import { profileUpdateBodySchema } from '@gruenerator/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const hasEarlyAccess = vi.hoisted(() => vi.fn());
vi.mock('../earlyAccess/earlyAccess.js', () => ({ hasEarlyAccess }));

import { requireSitesAccess } from './sitesEntitlement.js';

const USER_ID = '6f1c1d1e-8f3a-4c2b-9a51-2b7f0c4d9e10';

async function run(handler: typeof requireSitesAccess, req: Record<string, unknown>) {
  const res = {
    statusCode: 200,
    body: null as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(body: unknown) {
      this.body = body;
      return this;
    },
    next: vi.fn(),
  };
  await handler(req as never, res as never, res.next);
  return res;
}

beforeEach(() => {
  hasEarlyAccess.mockReset();
});

describe('requireSitesAccess', () => {
  it('answers 403 without access', async () => {
    hasEarlyAccess.mockResolvedValueOnce(false);
    const res = await run(requireSitesAccess, { user: { id: USER_ID } });
    expect(res.statusCode).toBe(403);
    expect(res.body).toEqual({ error: 'Sites ist für dein Konto nicht freigeschaltet' });
    expect(res.next).not.toHaveBeenCalled();
  });

  it('asks for Websites and lets the person through', async () => {
    hasEarlyAccess.mockResolvedValueOnce(true);
    expect((await run(requireSitesAccess, { user: { id: USER_ID } })).next).toHaveBeenCalledWith();
    expect(hasEarlyAccess).toHaveBeenCalledWith(USER_ID, 'sites');
  });

  it('answers 401 without a user', async () => {
    const res = await run(requireSitesAccess, {});
    expect(res.statusCode).toBe(401);
    expect(res.body).toEqual({ error: 'Nicht authentifiziert' });
    expect(hasEarlyAccess).not.toHaveBeenCalled();
  });
});

describe('profileUpdateBodySchema', () => {
  it('does not let a person write the unlock themselves', () => {
    expect(Object.keys(profileUpdateBodySchema.shape)).not.toContain('sites_unlocked');
  });
});
