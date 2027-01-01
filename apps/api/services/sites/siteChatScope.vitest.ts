import { beforeEach, describe, expect, it, vi } from 'vitest';

const requireSiteRole = vi.fn();
const readSiteOutline = vi.fn();
vi.mock('./siteAccess.js', () => ({ requireSiteRole }));
vi.mock('./siteDraftOps.js', () => ({ readSiteOutline }));

const { resolveSiteScope, SITE_SCOPE_OUTLINE_MAX } = await import('./siteChatScope.js');

const SITE = '00000000-0000-4000-8000-000000000001';
const outline = { subdomain: 'anna', page: { site_title: 'Anna' }, blocks: [] };

describe('resolveSiteScope', () => {
  beforeEach(() => {
    requireSiteRole.mockReset();
    readSiteOutline.mockReset();
  });

  it('binds nothing without the editor role', async () => {
    requireSiteRole.mockResolvedValue('forbidden');
    expect(await resolveSiteScope('u1', { id: SITE })).toBeNull();
    expect(requireSiteRole).toHaveBeenCalledWith(SITE, 'u1', 'editor');
    expect(readSiteOutline).not.toHaveBeenCalled();
  });

  it('carries role, selection and outline', async () => {
    requireSiteRole.mockResolvedValue({ role: 'editor', groupId: null, creatorId: 'u1' });
    readSiteOutline.mockResolvedValue({ ok: true, outline });
    const scope = await resolveSiteScope('u1', { id: SITE, blockId: 'b1', pageId: null });
    expect(scope).toEqual({
      siteId: SITE,
      subdomain: 'anna',
      title: 'Anna',
      role: 'editor',
      selection: { blockId: 'b1' },
      outline: JSON.stringify(outline),
    });
  });

  it('admin may publish; a huge outline stays out', async () => {
    requireSiteRole.mockResolvedValue({ role: 'admin', groupId: null, creatorId: 'u1' });
    const big = {
      ...outline,
      page: { site_title: '' },
      blocks: ['x'.repeat(SITE_SCOPE_OUTLINE_MAX)],
    };
    readSiteOutline.mockResolvedValue({ ok: true, outline: big });
    const scope = await resolveSiteScope('u1', { id: SITE });
    expect(scope).toMatchObject({ role: 'admin', title: 'anna', selection: null, outline: null });
  });
});
