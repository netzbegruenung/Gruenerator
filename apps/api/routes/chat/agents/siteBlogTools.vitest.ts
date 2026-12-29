import { SITE_POST_CHANGED_CODE } from '@gruenerator/contracts';
import { blockNoteToHtml, docSignals, docTextHash } from '@gruenerator/hocuspocus';
import { DOCUMENT_FRAGMENT_NAME, injectHtmlIntoFragment } from '@gruenerator/shared/yjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';

import { docHtmlToArticle } from '../../../services/sites/blog/articleHtml.js';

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
  preview: vi.fn(),
  readLive: vi.fn(),
  replace: vi.fn(),
  rename: vi.fn(),
  role: vi.fn(),
}));

vi.mock('../../../services/sites/siteAccess.js', () => ({ requireSiteRole: m.role }));
vi.mock('../../../services/docs/docContentService.js', () => ({
  readLiveDocument: m.readLive,
  replaceDocumentHtml: m.replace,
  DocumentWriteConflict: class extends Error {
    constructor(readonly code: string) {
      super(code);
    }
  },
}));
vi.mock('../../../services/docs/CollaborativeDocumentService.js', () => ({
  updateCollaborativeDocument: m.rename,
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
  previewSitePost: m.preview,
}));

import {
  makeBlogDeleteTool,
  makeBlogPublishTool,
  makeBlogReadTool,
  makeBlogWriteTool,
  realLineBreaks,
  replacePassages,
} from './siteBlogTools.js';
import { formatToolResult } from '../../mcp-server/chatToolBridge.js';

import type { PersonalToolCtx } from './personalDataTools.js';

const { DocumentWriteConflict } = await import('../../../services/docs/docContentService.js');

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
  coverImage: '',
  coverImageFocus: null,
  authorName: '',
  metaDescription: '',
  categories: [{ slug: 'verkehr', name: 'Verkehr' }],
  tags: [],
  publishedAt: null,
  createdAt: '',
  updatedAt: '',
  documentId: 'd0',
  hasUnpublishedChanges: false,
};

beforeEach(() => {
  vi.clearAllMocks();
  m.findSite.mockResolvedValue({ site });
  m.list.mockResolvedValue({
    ok: true,
    value: {
      posts: [{ ...item, documentId: 'd0', categories: [], tags: [] }],
      siteIsPublished: true,
    },
  });
  m.readLive.mockResolvedValue(stored('<p>Endlich.</p>'));
  m.role.mockResolvedValue({ role: 'editor' });
  m.preview.mockResolvedValue({ ok: true, value: { problems: [], notices: [] } });
  m.rename.mockResolvedValue({ status: 'ok' });
  m.terms.mockResolvedValue({ ok: true, value: [] });
  m.image.mockImplementation(async (_u: string, ref: string) =>
    ref.startsWith('stock:')
      ? { ok: true, url: '/api/image-picker/stock-image/rad.jpg' }
      : { ok: false, message: `Unbekannt: ${ref}` }
  );
});

describe('blog_lesen', () => {
  it('reads one article by its address, the text as Markdown, with the document link', async () => {
    m.get.mockResolvedValue({ ok: true, value: post });
    const result = await runner(makeBlogReadTool)({ site: 'anna', artikel: 'radweg' });
    expect(m.get).toHaveBeenCalledWith('u1', 's1', 'p1');
    expect(result).toMatchObject({
      id: 'p1',
      rev: 3,
      kategorien: ['Verkehr'],
      text: 'Endlich.',
      dokument: '/office/d0',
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
    expect(m.create.mock.calls[0]![3]).toContain('/api/image-picker/stock-image/rad.jpg');
    expect(result).toMatchObject({ ok: true, dokument: '/office/d0' });
  });

  it('drops a first heading that repeats the title', async () => {
    m.create.mockResolvedValue({ ok: true, value: post });
    await runner(makeBlogWriteTool)({
      site: 'anna',
      titel: 'Radweg',
      text: '## **Radweg**\n\nEndlich.',
    });
    expect(m.create.mock.calls[0]![3]).not.toMatch(/<h\d/);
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
      kurzfassung: 'Neu',
    });
    expect(m.update).toHaveBeenCalledWith('u1', 's1', 'p1', { excerpt: 'Neu', rev: 2 });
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

  it('refuses a passage of blanks only', () => {
    for (const text of ['A B', '']) {
      expect(replacePassages(text, [{ alt: '  \n ', neu: 'x' }])).toMatchObject({
        ok: false,
        message: expect.stringContaining('leer') as unknown,
      });
    }
  });

  it('refuses a passage that is missing or not unique', () => {
    expect(replacePassages('A. B.', [{ alt: 'C.', neu: 'D.' }])).toMatchObject({ ok: false });
    expect(replacePassages('Ja. Ja.', [{ alt: 'Ja.', neu: 'Nein.' }])).toMatchObject({
      ok: false,
      message: expect.stringContaining('2-mal') as unknown,
    });
  });
});

/** What Hocuspocus stores for `html` and answers with. */
function stored(html: string) {
  const doc = new Y.Doc();
  const fragment = doc.getXmlFragment('document-store');
  injectHtmlIntoFragment(fragment, html);
  const out = blockNoteToHtml(fragment);
  return { html: out, hash: docTextHash(out), signals: docSignals(fragment) };
}

const RICH = [
  '<table><tr><th>Jahr</th><th>Bäume</th></tr><tr><td>2026</td><td>200</td></tr></table>',
  '<h2>Plan</h2>',
  '<p>Wir pflanzen 200 neue Bäume.</p>',
  '<figure data-credit="Foto: Kim" data-wide="true">',
  '<img src="/api/share/abc/preview" alt="Ein Wald"><figcaption>Der Wald</figcaption></figure>',
  '<blockquote><p>Endlich.</p><footer>Alex, Stadtrat</footer></blockquote>',
  '<aside data-block="info-box"><p>Mitmachen am Samstag.</p></aside>',
  '<p>Ja. Ja. <u>Wichtig</u> und <a href="https://example.org">hier</a>.</p>',
].join('');

describe('the text in the document', () => {
  let live: ReturnType<typeof stored>;
  const write = (args: object) =>
    runner(makeBlogWriteTool)({ site: 'anna', artikel: 'p1', rev: 3, ...args });
  const serve = (html: string, signals: Partial<ReturnType<typeof stored>['signals']> = {}) => {
    const next = stored(html);
    live = { ...next, signals: { ...next.signals, ...signals } };
  };
  const nothingWritten = () => {
    expect(m.replace).not.toHaveBeenCalled();
    expect(m.update).not.toHaveBeenCalled();
    expect(m.rename).not.toHaveBeenCalled();
  };

  beforeEach(() => {
    const linked = { ...item, documentId: 'd1', categories: [], tags: [] };
    m.list.mockResolvedValue({ ok: true, value: { posts: [linked], siteIsPublished: true } });
    m.get.mockResolvedValue({ ok: true, value: { ...post, documentId: 'd1' } });
    m.update.mockResolvedValue({ ok: true, value: { ...post, documentId: 'd1', rev: 4 } });
    serve(RICH);
    m.readLive.mockImplementation(async () => live);
    m.replace.mockImplementation(
      async (_id: string, html: string, opts: { expectedHash?: string }) => {
        if (opts.expectedHash !== live.hash) throw new DocumentWriteConflict('TEXT_CHANGED');
        live = stored(html);
        return { html: live.html, live: true };
      }
    );
  });

  it('gives blog_lesen the Markdown of the live document, its textstand and its address', async () => {
    const result = await runner(makeBlogReadTool)({ site: 'anna', artikel: 'p1' });
    expect(result).toMatchObject({ textstand: live.hash, dokument: '/office/d1' });
    expect(result['text']).toContain('<table>');
    expect(result['text']).toContain('> — Alex, Stadtrat');
  });

  it('keeps tables, quote source, info box and picture details through ersetzen', async () => {
    const before = live.html;
    const result = await write({
      ersetzen: [{ alt: 'Wir pflanzen 200 neue Bäume.', neu: 'Es kommen 200 neue Bäume.' }],
    });
    expect(result['ok']).toBe(true);
    expect(live.html).toBe(
      before.replace('Wir pflanzen 200 neue Bäume.', 'Es kommen 200 neue Bäume.')
    );
    expect(m.replace).toHaveBeenCalledWith('d1', expect.any(String), {
      userId: 'u1',
      expectedHash: docTextHash(before),
      refuseOpenSuggestions: true,
    });
    // Text alone changes no field of the article, so no rev moves.
    expect(m.update).not.toHaveBeenCalled();
    expect(String(result['note'])).toContain('/office/d1');
  });

  it('replaces the whole text with a matching textstand', async () => {
    const result = await write({ text: 'Ganz neu.', textstand: live.hash });
    expect(result['ok']).toBe(true);
    expect(live.html).toBe('<p>Ganz neu.</p>');
  });

  const UNTOUCHABLE =
    'In diesem Dokument stehen Inhalte, die ich hier nicht unverändert zurückschreiben kann. Bearbeite es direkt: /office/d1';
  const whole = () => ({ text: 'Neu.', textstand: live.hash });
  const passage = () => ({ ersetzen: [{ alt: 'Plan', neu: 'Ziel' }] });
  const both = [whole, passage];
  const answer = (html: string) => () => {
    live = { ...live, html };
  };

  it.each<[string, () => void, Array<() => object>, string]>([
    ['no textstand', () => {}, [() => ({ text: 'Neu.' })], 'textstand'],
    [
      'an outdated textstand',
      () => {},
      [() => ({ text: 'Neu.', textstand: 'alt', kurzfassung: 'x' })],
      'Der Text wurde inzwischen geändert. Lies ihn mit blog_lesen neu.',
    ],
    [
      'a passage that is not there exactly once',
      () => {},
      [
        () => ({ ersetzen: [{ alt: 'Nirgends.', neu: 'x' }] }),
        () => ({ ersetzen: [{ alt: 'Ja.', neu: 'x' }] }),
      ],
      '',
    ],
    [
      'open suggestions',
      () => serve(RICH, { openSuggestions: true }),
      both,
      'Änderungsvorschläge offen',
    ],
    [
      'open comments',
      () => serve(RICH, { openComments: true }),
      both,
      'In diesem Dokument gibt es offene Kommentare, die beim Ändern von hier aus ihre Stelle im Text verlieren würden. Bearbeite es direkt: /office/d1.',
    ],
    ['a video', () => serve(RICH, { media: true }), both, UNTOUCHABLE],
    [
      'a checklist',
      () => serve('<ul><li><input type="checkbox">Plakate</li></ul>'),
      both,
      UNTOUCHABLE,
    ],
    ['colours', () => serve(RICH, { colors: true }), both, UNTOUCHABLE],
    ['a mention', () => serve(RICH, { mentions: true }), both, UNTOUCHABLE],
    [
      'merged cells',
      answer('<table><tr><td colspan="2">a</td></tr><tr><td>b</td><td>c</td></tr></table>'),
      both,
      UNTOUCHABLE,
    ],
    [
      'a picture from outside',
      answer('<p><img src="https://fremd.test/a.jpg" alt="a"></p>'),
      both,
      UNTOUCHABLE,
    ],
    [
      'a person who may only look at the website',
      () => m.role.mockResolvedValue('forbidden'),
      [() => ({ titel: 'x', bisheriger_titel: 'Radweg' })],
      'Du darfst diese Website nur ansehen',
    ],
    [
      'an outdated rev, also when only the title changes',
      () => {},
      [() => ({ rev: 2, titel: 'Neu', bisheriger_titel: 'Radweg' })],
      'changed',
    ],
    [
      'a title someone changed meanwhile',
      () => {},
      [() => ({ titel: 'Neu', bisheriger_titel: 'Alter Weg' }), () => ({ titel: 'Neu' })],
      'blog_lesen',
    ],
  ])('writes nothing with %s', async (_name, arrange, attempts, message) => {
    arrange();
    for (const args of attempts) {
      const result = await write(args());
      expect(result['error']).toContain(message);
    }
    nothingWritten();
  });

  it('renames and changes the excerpt without a textstand, whatever the document holds', async () => {
    serve(RICH, { media: true });
    const result = await write({
      titel: 'Neuer Titel',
      bisheriger_titel: 'Radweg',
      kurzfassung: 'Kurz.',
    });
    expect(result['ok']).toBe(true);
    expect(m.rename).toHaveBeenCalledWith(expect.any(Function), 'd1', 'u1', expect.any(Array), {
      title: 'Neuer Titel',
    });
    expect(m.update).toHaveBeenCalledWith('u1', 's1', 'p1', { excerpt: 'Kurz.', rev: 3 });
    expect(m.replace).not.toHaveBeenCalled();
  });

  it('saves no text when the article fields are refused', async () => {
    m.update.mockResolvedValue({
      ok: false,
      reason: 'conflict',
      code: SITE_POST_CHANGED_CODE,
      message: 'x',
    });
    const result = await write({ text: 'Neu.', textstand: live.hash, kurzfassung: 'k' });
    expect(result['error']).toBe('changed');
    expect(m.replace).not.toHaveBeenCalled();
  });

  it('takes the other fields of a document with open comments', async () => {
    serve(RICH, { openComments: true });
    const result = await write({ titel: 'Neu', bisheriger_titel: 'Radweg', kurzfassung: 'Kurz.' });
    expect(result['ok']).toBe(true);
  });

  it('tells through MCP what is stored when the text is refused after the fields', async () => {
    m.replace.mockRejectedValue(new DocumentWriteConflict('TEXT_CHANGED'));
    const { text, isError } = formatToolResult(
      await write({ text: 'Neu.', textstand: live.hash, kurzfassung: 'k' })
    );
    expect(isError).toBe(true);
    expect(text).toContain('Der Text wurde inzwischen geändert.');
    expect(text).toContain('die übrigen Angaben (neue rev 4)');
  });

  it('tells through MCP what is stored when the title fails after the text', async () => {
    m.rename.mockResolvedValue({ status: 'forbidden' });
    const { text, isError } = formatToolResult(
      await write({
        text: 'Neu.',
        textstand: live.hash,
        titel: 'Anders',
        bisheriger_titel: 'Radweg',
        kurzfassung: 'k',
      })
    );
    expect(isError).toBe(true);
    expect(text).toContain('Der Titel ließ sich nicht ändern.');
    expect(text).toContain('der Text und die übrigen Angaben (neue rev 4)');
  });

  it('fails with the message of the web when publishing meets an open suggestion', async () => {
    const message =
      'Der Artikel kann so nicht online gehen: Im Dokument sind noch Änderungsvorschläge offen';
    m.publish.mockResolvedValue({
      ok: false,
      reason: 'invalid',
      message,
      issues: [{ field: 'body', message: 'Im Dokument sind noch Änderungsvorschläge offen' }],
    });
    const result = await runner(makeBlogPublishTool)({
      site: 'anna',
      artikel: 'p1',
      rev: 3,
      veroeffentlichen: true,
    });
    expect(result).toMatchObject({ error: message, dokument: '/office/d1' });
  });

  it('passes on what the website shows differently after publishing', async () => {
    m.publish.mockResolvedValue({ ok: true, value: { ...post, status: 'published' } });
    m.preview.mockResolvedValue({
      ok: true,
      value: { problems: [], notices: ['link_editable'] },
    });
    const result = await runner(makeBlogPublishTool)({
      site: 'anna',
      artikel: 'p1',
      rev: 3,
      veroeffentlichen: true,
    });
    expect(String(result['note'])).toContain('per Link bearbeitbar');
  });
});

describe('a new article with text', () => {
  it('keeps quote with source, info box, table, picture and links in the document', async () => {
    m.create.mockResolvedValue({ ok: true, value: { ...post, documentId: 'd2' } });
    const result = await runner(makeBlogWriteTool)({
      site: 'anna',
      titel: 'Radweg',
      text: [
        'Mehr auf [gruene.at](https://gruene.at/rad).',
        '> Der Radweg kommt.\n>\n> — Anna, Rätin',
        '> [!info]\n> Baubeginn im Mai.',
        '| Jahr | km |\n| --- | --- |\n| 2026 | 4 |',
        '![Rad](stock:rad "Am Fluss")',
      ].join('\n\n'),
    });
    const fragment = new Y.Doc().getXmlFragment(DOCUMENT_FRAGMENT_NAME);
    injectHtmlIntoFragment(fragment, m.create.mock.calls[0]![3] as string);
    const { body } = docHtmlToArticle(blockNoteToHtml(fragment), 'Radweg');
    expect(body.content?.map((node) => node.type)).toEqual([
      'paragraph',
      'blockquote',
      'infoBox',
      'table',
      'image',
    ]);
    expect(body.content?.[0]?.content).toContainEqual({
      type: 'text',
      text: 'gruene.at',
      marks: [{ type: 'link', attrs: { href: 'https://gruene.at/rad' } }],
    });
    expect(body.content?.[1]?.attrs).toEqual({ cite: 'Anna, Rätin' });
    expect(JSON.stringify(body.content?.[1])).toContain('Der Radweg kommt.');
    expect(JSON.stringify(body.content?.[2])).toContain('Baubeginn im Mai.');
    expect(body.content?.[3]?.content).toHaveLength(2);
    expect(body.content?.[4]?.attrs).toMatchObject({
      src: '/api/image-picker/stock-image/rad.jpg',
      alt: 'Rad',
      caption: 'Am Fluss',
    });
    expect(result).toMatchObject({ dokument: '/office/d2' });
    expect(String(result['note'])).toContain('/office/d2');
  });
});
