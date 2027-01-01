import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  precheck: vi.fn(),
  create: vi.fn(),
  generate: vi.fn(),
  outline: vi.fn(),
}));

vi.mock('../siteService.js', () => ({
  precheckSiteCreate: m.precheck,
  createSiteFor: m.create,
}));
vi.mock('../siteDraftOps.js', () => ({ applySiteDraftOps: vi.fn(), readSiteOutline: m.outline }));
vi.mock('./runSiteGeneration.js', () => ({ runSiteGeneration: m.generate }));

const { createGeneratedSite, rebuildSiteFromDescription } =
  await import('./createGeneratedSite.js');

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

describe('rebuildSiteFromDescription', () => {
  it('refuses a form before asking the model', async () => {
    m.generate.mockReset();
    m.outline.mockResolvedValue({
      ok: true,
      outline: { role: 'editor', page: { format: { kind: 'links', design: 'klar' } }, pages: [] },
    });
    expect(
      await rebuildSiteFromDescription('u1', 's1', {
        description: 'x',
        locale: 'de-DE',
        signal: new AbortController().signal,
      })
    ).toEqual({
      ok: false,
      code: 'generation_failed',
      message:
        'Das ist eine Linkseite oder eine Visitenkarte, keine Website. Ändere einzelne Inhalte mit site_bearbeiten.',
    });
    expect(m.generate).not.toHaveBeenCalled();
  });
});
