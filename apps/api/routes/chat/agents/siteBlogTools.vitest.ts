import { SITE_POST_CHANGED_CODE, emptyArticleDoc } from '@gruenerator/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  findSite: vi.fn(),
  list: vi.fn(),
  get: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  publish: vi.fn(),
  trash: vi.fn(),
  terms: vi.fn(),
  image: vi.fn(),
}));

vi.mock('../../../services/sites/siteService.js', () => ({
  listSitesFor: vi.fn(),
  publishSiteFor: vi.fn(),
  publicSiteUrl: (subdomain: string) => `https://grsites.test/${subdomain}`,
}));
vi.mock('../../../services/sites/siteDraftOps.js', () => ({
  findSite: m.findSite,
  applySiteDraftOps: vi.fn(),
  readSiteOutline: vi.fn(),
}));
vi.mock('../../../services/sites/generation/createGeneratedSite.js', () => ({}));
vi.mock('../../../services/sites/siteImages.js', () => ({ resolveSiteImage: m.image }));
vi.mock('../../../services/sites/blog/termService.js', () => ({ listSiteTerms: m.terms }));
vi.mock('../../../services/sites/blog/postService.js', () => ({
  listSitePosts: m.list,
  getSitePost: m.get,
  createSitePost: m.create,
  updateSitePost: m.update,
  publishSitePost: m.publish,
  trashSitePost: m.trash,
}));

import {
  makeBlogDeleteTool,
  makeBlogPublishTool,
  makeBlogReadTool,
  makeBlogWriteTool,
  dropTitleHeading,
  realLineBreaks,
  replacePassages,
} from './siteBlogTools.js';

import type { PersonalToolCtx } from './personalDataTools.js';

const ctx = {
  state: { agentConfig: { userId: 'u1' }, messages: [] },
  sourceRegistry: { note: vi.fn() },
} as unknown as PersonalToolCtx;

type Run = (args: unknown) => Promise<Record<string, unknown>>;
const runner =
  (make: (c: PersonalToolCtx) => { execute?: unknown }): Run =>
  (args) =>
    (make(ctx).execute as (a: unknown, o: unknown) => Promise<Record<string, unknown>>)(args, {
      toolCallId: 't',
      messages: [],
    });

const site = { id: 's1', subdomain: 'anna', is_published: true };
const item = { id: 'p1', rev: 3, slug: 'radweg', title: 'Radweg', status: 'draft' };
const post = {
  ...item,
  siteId: 's1',
  excerpt: '',
  body: emptyArticleDoc(),
  coverImage: '',
  coverImageFocus: null,
  authorName: '',
  metaDescription: '',
  categories: [{ slug: 'verkehr', name: 'Verkehr' }],
  tags: [],
  publishedAt: null,
  createdAt: '',
  updatedAt: '',
  hasUnpublishedChanges: false,
};

beforeEach(() => {
  vi.clearAllMocks();
  m.findSite.mockResolvedValue({ site });
  m.list.mockResolvedValue({
    ok: true,
    value: { posts: [{ ...item, categories: [], tags: [] }], siteIsPublished: true },
  });
  m.terms.mockResolvedValue({ ok: true, value: [] });
  m.image.mockImplementation(async (_u: string, ref: string) =>
    ref.startsWith('stock:')
      ? { ok: true, url: '/api/image-picker/stock-image/rad.jpg' }
      : { ok: false, message: `Unbekannt: ${ref}` }
  );
});

describe('blog_lesen', () => {
  it('reads one article by its address, the text as Markdown, with the editor link', async () => {
    m.get.mockResolvedValue({ ok: true, value: post });
    const result = await runner(makeBlogReadTool)({ site: 'anna', artikel: 'radweg' });
    expect(m.get).toHaveBeenCalledWith('u1', 's1', 'p1');
    expect(result).toMatchObject({
      id: 'p1',
      rev: 3,
      kategorien: ['Verkehr'],
      editor_link: '/sites/anna/blog/p1',
    });
    expect(result).not.toHaveProperty('oeffentlich');
  });
});

describe('blog_artikel_schreiben', () => {
  it('resolves picture references in the text before saving a new draft', async () => {
    m.create.mockResolvedValue({ ok: true, value: post });
    const result = await runner(makeBlogWriteTool)({
      site: 'anna',
      titel: 'Radweg',
      text: 'Endlich.\n\n![Ein Radweg](stock:Radweg Freiburg)',
    });
    // A keyword with a space is still a picture, and resolves as written.
    expect(m.image).toHaveBeenCalledWith('u1', 'stock:Radweg Freiburg');
    const fields = m.create.mock.calls[0]![2] as { body: { content: unknown[] } };
    expect(JSON.stringify(fields.body)).toContain('/api/image-picker/stock-image/rad.jpg');
    expect(result).toMatchObject({ ok: true, editor_link: '/sites/anna/blog/p1' });
  });

  it('drops a first heading that repeats the title', async () => {
    m.create.mockResolvedValue({ ok: true, value: post });
    await runner(makeBlogWriteTool)({
      site: 'anna',
      titel: 'Radweg',
      text: '## **Radweg**\n\nEndlich.',
    });
    const fields = m.create.mock.calls[0]![2] as { body: unknown };
    expect(JSON.stringify(fields.body)).not.toContain('heading');
  });

  it('saves nothing when a picture reference does not resolve', async () => {
    const result = await runner(makeBlogWriteTool)({
      site: 'anna',
      text: '![x](https://fremd.test/bild.jpg)',
    });
    expect(result['error']).toContain('Unbekannt');
    expect(m.create).not.toHaveBeenCalled();
  });

  it('asks for the rev before changing an article', async () => {
    const result = await runner(makeBlogWriteTool)({ site: 'anna', artikel: 'p1', titel: 'Neu' });
    expect(String(result['error'])).toContain('rev');
    expect(m.update).not.toHaveBeenCalled();
  });

  it('says to read again when the article changed meanwhile', async () => {
    m.update.mockResolvedValue({
      ok: false,
      reason: 'conflict',
      code: SITE_POST_CHANGED_CODE,
      message: 'x',
    });
    const result = await runner(makeBlogWriteTool)({
      site: 'anna',
      artikel: 'radweg',
      rev: 2,
      titel: 'Neu',
    });
    expect(m.update).toHaveBeenCalledWith('u1', 's1', 'p1', { title: 'Neu', rev: 2 });
    expect(result['error']).toBe('changed');
  });

  it('names the field in the tool language when a limit is exceeded', async () => {
    const result = await runner(makeBlogWriteTool)({ site: 'anna', beschreibung: 'x'.repeat(400) });
    expect(result['issues']).toEqual([expect.objectContaining({ path: 'beschreibung' })]);
    expect(m.create).not.toHaveBeenCalled();
  });
});

describe('blog_artikel_veroeffentlichen', () => {
  it('gives the public address once the website is online', async () => {
    m.publish.mockResolvedValue({ ok: true, value: { ...post, rev: 4, status: 'published' } });
    const result = await runner(makeBlogPublishTool)({
      site: 'anna',
      artikel: 'radweg',
      rev: 3,
      veroeffentlichen: true,
    });
    expect(m.publish).toHaveBeenCalledWith('u1', 's1', 'p1', { action: 'publish', rev: 3 });
    expect(result['oeffentlich']).toBe('https://grsites.test/anna/blog/radweg');
  });

  it('says the article shows only with the website while that is offline', async () => {
    m.findSite.mockResolvedValue({ site: { ...site, is_published: false } });
    m.publish.mockResolvedValue({ ok: true, value: { ...post, status: 'published' } });
    const result = await runner(makeBlogPublishTool)({
      site: 'anna',
      artikel: 'radweg',
      rev: 3,
      veroeffentlichen: true,
    });
    expect(result).not.toHaveProperty('oeffentlich');
    expect(String(result['note'])).toContain('site_veroeffentlichen');
  });
});

describe('blog_artikel_loeschen', () => {
  it('passes the refusal of a non-admin through', async () => {
    m.trash.mockResolvedValue({ ok: false, reason: 'forbidden', message: 'Nur Admins' });
    const result = await runner(makeBlogDeleteTool)({ site: 'anna', artikel: 'radweg' });
    expect(result['error']).toBe('Nur Admins');
  });
});

describe('ersetzen and twice-escaped line breaks', () => {
  it('repairs a text that arrives with the characters \\n instead of line breaks', () => {
    expect(realLineBreaks('Eins.\\n\\n## Zwei')).toBe('Eins.\n\n## Zwei');
    // A real line break means the text came through right; a `\n` in it is then meant.
    expect(realLineBreaks('C:\\new\nZeile')).toBe('C:\\new\nZeile');
  });

  it('replaces only the named passage and leaves pictures and the rest as they were', () => {
    const text = 'Wir pflanzen 200 neue Bäume.\n\n![Wald](stock:wald)\n\n## Wie es weitergeht';
    const result = replacePassages(text, [
      { alt: 'Wir pflanzen 200 neue Bäume.', neu: 'Es kommen 200 neue Bäume.' },
    ]);
    expect(result).toEqual({
      ok: true,
      text: 'Es kommen 200 neue Bäume.\n\n![Wald](stock:wald)\n\n## Wie es weitergeht',
    });
  });

  it('refuses a passage that is missing or not unique', () => {
    expect(replacePassages('A. B.', [{ alt: 'C.', neu: 'D.' }])).toMatchObject({ ok: false });
    expect(replacePassages('Ja. Ja.', [{ alt: 'Ja.', neu: 'Nein.' }])).toMatchObject({
      ok: false,
      message: expect.stringContaining('2-mal') as unknown,
    });
  });
});

describe('dropTitleHeading', () => {
  it('drops only a first heading equal to the title', () => {
    expect(dropTitleHeading('# Neue Fahrradstraße\n\nText', 'Neue  Fahrradstraße')).toBe('Text');
    expect(dropTitleHeading('## Anders\n\nText', 'Titel')).toBe('## Anders\n\nText');
    expect(dropTitleHeading('Text\n\n## Titel', 'Titel')).toBe('Text\n\n## Titel');
    expect(dropTitleHeading('## Titel', '')).toBe('## Titel');
  });
});
