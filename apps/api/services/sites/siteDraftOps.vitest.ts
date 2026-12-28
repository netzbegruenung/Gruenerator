import { beforeEach, describe, expect, it, vi } from 'vitest';

const { queryMock, internalMock, roleMock, rolesMock, ensureMock, readMock } = vi.hoisted(() => ({
  queryMock: vi.fn(),
  internalMock: vi.fn(),
  roleMock: vi.fn(),
  rolesMock: vi.fn(),
  ensureMock: vi.fn(),
  readMock: vi.fn(),
}));

vi.mock('../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({ query: queryMock }),
}));
vi.mock('../../database/services/DrizzleService.js', () => ({ getDrizzleInstance: vi.fn() }));
vi.mock('../collab/hocuspocusInternal.js', async () => {
  const actual = await vi.importActual<typeof import('../collab/hocuspocusInternal.js')>(
    '../collab/hocuspocusInternal.js'
  );
  return { ...actual, hocuspocusInternal: internalMock };
});
vi.mock('./siteAccess.js', () => ({ requireSiteRole: roleMock, getSiteRoles: rolesMock }));
vi.mock('./siteDraftDoc.js', () => ({
  ensureSiteDraft: ensureMock,
  readSiteDraft: readMock,
  siteRoom: (id: string) => `site-${id}`,
}));
vi.mock('./siteMapper.js', () => ({
  toSite: (r: unknown) => r,
  toSiteListPreview: () => null,
}));
vi.mock('./publishLocale.js', () => ({ resolvePublishLocale: async () => 'de-DE' }));
vi.mock('./generation/runSiteGeneration.js', () => ({
  pickImage: async (text: string) =>
    text === 'nichts' ? '' : '/api/image-picker/stock-image/x.jpg',
}));

import { HocuspocusInternalError } from '../collab/hocuspocusInternal.js';

import { applySiteDraftOps, pickSite, readSiteOutline } from './siteDraftOps.js';

const SITE_ID = '11111111-1111-4111-8111-111111111111';
const row = { id: SITE_ID, subdomain: 'anna', site_title: 'Anna', sections: null };

beforeEach(() => {
  vi.clearAllMocks();
  roleMock.mockResolvedValue({ role: 'editor', groupId: null, creatorId: 'u1' });
  ensureMock.mockResolvedValue({ seeded: false });
  readMock.mockResolvedValue(null);
});

describe('applySiteDraftOps', () => {
  it('refuses below editor without touching the draft', async () => {
    roleMock.mockResolvedValue('forbidden');
    const result = await applySiteDraftOps('u1', SITE_ID, [
      { op: 'hide_block', block: 'b1', hidden: true },
    ]);
    expect(result).toEqual({ ok: false, code: 'forbidden' });
    expect(internalMock).not.toHaveBeenCalled();
  });

  it('reports an invalid operation with its path, before Hocuspocus', async () => {
    const result = await applySiteDraftOps('u1', SITE_ID, [{ op: 'set_block', block: 'b1' }]);
    expect(result).toMatchObject({ ok: false, code: 'invalid' });
    expect(result.ok === false && 'issues' in result && result.issues[0]?.path).toMatch(/^ops\.0/);
    expect(internalMock).not.toHaveBeenCalled();
  });

  it('resolves a stock keyword and sends the URL', async () => {
    queryMock.mockResolvedValue([row]);
    internalMock.mockResolvedValue({ ok: true, added: [] });
    await applySiteDraftOps('u1', SITE_ID, [
      { op: 'set_page', rev: 'abcdef12', profile_image: 'stock:Fahrrad' },
    ]);
    expect(internalMock).toHaveBeenCalledWith('POST', `/internal/site/${SITE_ID}/ops`, {
      ops: [
        { op: 'set_page', rev: 'abcdef12', profile_image: '/api/image-picker/stock-image/x.jpg' },
      ],
    });
  });

  it('refuses a raw outside URL and a media item of someone else', async () => {
    queryMock.mockResolvedValue([]);
    const result = await applySiteDraftOps('u1', SITE_ID, [
      { op: 'set_page', rev: 'abcdef12', profile_image: 'https://evil.example/x.png' },
      { op: 'add_item', block: 'b1', image: 'mediathek:abc123' },
    ]);
    expect(result).toMatchObject({
      ok: false,
      code: 'invalid',
      issues: [{ path: 'ops.0.profile_image' }, { path: 'ops.1.image' }],
    });
    expect(internalMock).not.toHaveBeenCalled();
  });

  it('maps a changed draft to the stale block ids', async () => {
    queryMock.mockResolvedValue([row]);
    internalMock.mockRejectedValue(
      new HocuspocusInternalError('POST', '/site/x/ops', 409, {
        code: 'SITE_DRAFT_CHANGED',
        stale: ['b1'],
      })
    );
    const result = await applySiteDraftOps('u1', SITE_ID, [
      { op: 'remove_block', block: 'b1', rev: 'abcdef12' },
    ]);
    expect(result).toEqual({ ok: false, code: 'changed', stale: ['b1'] });
  });

  it('a write that went through stays ok when reading the outline afterwards fails', async () => {
    queryMock.mockResolvedValueOnce([row]).mockRejectedValueOnce(new Error('pg down'));
    internalMock.mockResolvedValueOnce({ added: [{ op: 0, id: 'b1' }] });
    const result = await applySiteDraftOps('u1', SITE_ID, [
      { op: 'remove_block', block: 'b0', rev: 'abcdef12' },
    ]);
    expect(result).toEqual({
      ok: true,
      added: [{ op: 0, id: 'b1' }],
      outline: null,
      undoable: false,
    });
  });

  it('passes the issues of an operation that does not apply', async () => {
    queryMock.mockResolvedValue([row]);
    const issues = [{ path: 'ops.0', message: 'Block „b1“ gibt es nicht' }];
    internalMock.mockRejectedValue(
      new HocuspocusInternalError('POST', '/site/x/ops', 400, { code: 'SITE_OPS_INVALID', issues })
    );
    const result = await applySiteDraftOps('u1', SITE_ID, [
      { op: 'hide_block', block: 'b1', hidden: true },
    ]);
    expect(result).toEqual({ ok: false, code: 'invalid', issues });
  });
});

describe('the article source of a link page', () => {
  const OTHER = '22222222-2222-4222-8222-222222222222';
  const THIRD = '33333333-3333-4333-8333-333333333333';
  const source = async (posts_from: string, role = 'editor') => {
    queryMock.mockResolvedValue([
      row,
      { ...row, id: OTHER, subdomain: 'anna-beispiel', site_title: 'Blog Musterstadt' },
      { ...row, id: THIRD, subdomain: 'ov', site_title: 'Grüne Musterstadt' },
    ]);
    rolesMock.mockResolvedValue(
      new Map([
        [SITE_ID, 'admin'],
        [OTHER, role],
        [THIRD, role],
      ])
    );
    internalMock.mockResolvedValue({ added: [] });
    return applySiteDraftOps('u1', SITE_ID, [{ op: 'set_format', rev: 'abcdef12', posts_from }]);
  };
  const sent = () => (internalMock.mock.calls[0]?.[2] as { ops: unknown[] }).ops[0];

  it.each(['anna-beispiel', 'Blog Muster', OTHER])('finds it by %s', async (ref) => {
    expect((await source(ref)).ok).toBe(true);
    expect(sent()).toMatchObject({ posts_from: OTHER });
  });

  it('passes on an empty source', async () => {
    expect((await source('')).ok).toBe(true);
    expect(sent()).toMatchObject({ posts_from: '' });
  });

  it.each([
    ['unknown', 'gibtsnicht', 'editor'],
    ['ambiguous', 'musterstadt', 'editor'],
    ['not editable', 'anna-beispiel', 'viewer'],
    ['the page itself', SITE_ID, 'editor'],
  ])('refuses one that is %s', async (_case, ref, role) => {
    expect(await source(ref, role)).toMatchObject({
      ok: false,
      code: 'invalid',
      issues: [{ path: 'ops.0.posts_from' }],
    });
    expect(internalMock).not.toHaveBeenCalled();
  });
});

describe('readSiteOutline', () => {
  it('names the form of the page', async () => {
    queryMock.mockResolvedValue([row]);
    const format = { kind: 'card', design: 'karte', intro: 'Hallo' };
    readMock.mockResolvedValue({
      site_title: 'Anna',
      tagline: '',
      profile_image: '',
      variant: 'hell',
      header: 'hell',
      contact_email: '',
      contact_phone: '',
      social_links: {},
      format,
      pages: [{ id: 'start', slug: '', title: '', blocks: [{ id: 'hero', type: 'hero' }] }],
    });
    const read = await readSiteOutline('u1', SITE_ID);
    expect(read.ok && read.outline.page.format).toEqual(format);
  });
});

describe('pickSite', () => {
  const sites = [
    { id: 'a', subdomain: 'anna', site_title: 'Anna für Musterstadt' },
    { id: 'b', subdomain: 'ortsverband', site_title: 'Grüne Musterstadt' },
  ] as unknown as Parameters<typeof pickSite>[0];

  it('finds by address, then by a unique title part', () => {
    expect(pickSite(sites, 'ortsverband')).toEqual({ site: sites[1] });
    expect(pickSite(sites, 'anna für')).toEqual({ site: sites[0] });
  });

  it('asks back when a title part fits two', () => {
    expect(pickSite(sites, 'musterstadt')).toMatchObject({
      error: expect.stringContaining('Mehrere'),
    });
  });
});
