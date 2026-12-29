import { beforeEach, describe, expect, it, vi } from 'vitest';

const requireSiteRole = vi.fn();
const readSiteOutline = vi.fn();
const findSitePost = vi.fn();
vi.mock('./blog/postService.js', () => ({ findSitePost }));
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

  it('binds the open article from its row, without its text', async () => {
    requireSiteRole.mockResolvedValue({ role: 'editor', groupId: null, creatorId: 'u1' });
    readSiteOutline.mockResolvedValue({ ok: true, outline });
    findSitePost.mockResolvedValue({ ok: true, value: { id: 'p1', title: 'Radweg' } });
    const scope = await resolveSiteScope('u1', { id: SITE, postId: 'p1' });
    expect(findSitePost).toHaveBeenCalledWith('u1', SITE, 'p1');
    expect(scope).toMatchObject({ article: { id: 'p1', title: 'Radweg' }, outline: null });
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
