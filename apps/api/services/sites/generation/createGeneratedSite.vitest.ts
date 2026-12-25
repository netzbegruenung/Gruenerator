import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  precheck: vi.fn(),
  create: vi.fn(),
  generate: vi.fn(),
}));

vi.mock('../siteService.js', () => ({
  precheckSiteCreate: m.precheck,
  createSiteFor: m.create,
}));
vi.mock('../siteDraftOps.js', () => ({ applySiteDraftOps: vi.fn(), readSiteOutline: vi.fn() }));
vi.mock('./runSiteGeneration.js', () => ({ runSiteGeneration: m.generate }));

const { createGeneratedSite } = await import('./createGeneratedSite.js');

const input = {
  subdomain: 'anna',
  description: 'x',
  email: 'a@b.de',
  locale: 'de-DE' as const,
  groupId: null,
  signal: new AbortController().signal,
};

describe('createGeneratedSite', () => {
  beforeEach(() => {
    for (const fn of Object.values(m)) fn.mockReset();
  });

  it('refuses a taken address before generating anything', async () => {
    const taken = { ok: false, code: 'taken', message: 'Diese Adresse ist bereits vergeben' };
    m.precheck.mockResolvedValue(taken);
    expect(await createGeneratedSite('u1', input)).toEqual(taken);
    expect(m.precheck).toHaveBeenCalledWith('u1', { subdomain: 'anna', group_id: null });
    expect(m.generate).not.toHaveBeenCalled();
    expect(m.create).not.toHaveBeenCalled();
  });

  it('generates once the pre-check passes', async () => {
    m.precheck.mockResolvedValue(null);
    m.generate.mockResolvedValue(undefined);
    const result = await createGeneratedSite('u1', input);
    expect(m.generate).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ ok: false, code: 'generation_failed' });
  });
});
