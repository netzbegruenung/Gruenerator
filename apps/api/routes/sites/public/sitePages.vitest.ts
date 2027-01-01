import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, get as httpGet, type IncomingHttpHeaders, type Server } from 'node:http';
import { type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  emptyArticleDoc,
  type PublicSitePost,
  type PublishedSiteSnapshot,
  publishedSiteSnapshotSchema,
} from '@gruenerator/contracts';
import { type SiteChatView } from '@gruenerator/sites-design/server';
import express, { type Request, type Response } from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { type SitePagesOptions } from './sitePages.js';

const cacheDir = join(tmpdir(), `site-pages-thumb-cache-${process.pid}`);
vi.mock('../../../config/env.js', () => ({ env: { THUMBNAIL_CACHE_DIR: cacheDir } }));
vi.mock('../../../services/sharepicCreator/catalog.js', () => ({
  liveStockPhoto: vi.fn(async () => {
    throw new Error('live photos are not served on sites');
  }),
}));
vi.mock('../../../services/fonts/brandFonts.js', () => ({
  brandFontPath: () => '/nonexistent/brand.woff2',
}));

const { createSiteAssets } = await import('./siteAssets.js');
const { cspHash, SITE_BARE_CSP, siteCsp } = await import('./siteSecurity.js');
const { createSitePagesRouter, CUSTOM_ORIGIN_LOCAL } = await import('./sitePages.js');

const LARGEST = 'patrick-hendry-vlA_C_HTc1A-unsplash.jpg';

const snapshot = (overrides: Record<string, unknown> = {}): PublishedSiteSnapshot =>
  publishedSiteSnapshotSchema.parse({
    version: 3,
    locale: 'de-DE',
    site_title: 'Anna Beispiel',
    tagline: '',
    profile_image: '',
    contact_email: '',
    contact_phone: '',
    social_links: {},
    sections: {
      pages: [
        {
          id: 'start',
          slug: '',
          title: '',
          blocks: [
            { id: 'hero', type: 'hero' },
            {
              id: 'feed',
              type: 'socialFeed',
              title: 'Instagram',
              instagramUsername: 'anna',
            },
          ],
        },
        {
          id: 'themen',
          slug: 'themen',
          title: 'Themen',
          blocks: [{ id: 'th-q', type: 'quote', text: 'Unsere Themen', author: 'Anna', role: '' }],
        },
      ],
    },
    legal: {
      name: 'Anna Beispiel',
      street: 'Musterstraße 1',
      postal_code: '10115',
      city: 'Berlin',
      email: 'anna@example.org',
      phone: '+49 30 123456',
    },
    ...overrides,
  });

const GERMAN = snapshot();
const AUSTRIAN = snapshot({ locale: 'de-AT' });
const WITH_HERO = snapshot({
  sections: {
    pages: [
      {
        id: 'start',
        slug: '',
        title: '',
        blocks: [
          { id: 'hero', type: 'hero' },
          {
            id: 'banner',
            type: 'heroImage',
            imageUrl: `/api/image-picker/stock-image/${LARGEST}`,
            title: 'Für ein grünes Morgen',
            subtitle: '',
          },
        ],
      },
    ],
  },
});

const ORIGIN = 'https://grsites.de';
const STOCK = `/api/image-picker/stock-image/${LARGEST}`;
const WITH_PROFILE = snapshot({ profile_image: STOCK });

const languages = vi.fn<NonNullable<SitePagesOptions['languages']>>();
const loadSnapshot = vi.fn<(handle: string) => Promise<PublishedSiteSnapshot | null>>();
const customHostnameFor = vi.fn<(handle: string) => string | null>();
const loadPreview =
  vi.fn<(token: string) => Promise<{ handle: string; snapshot: PublishedSiteSnapshot } | null>>();
const FRAME_ANCESTORS = ['https://gruenerator.eu', 'tauri://localhost'];

const post = (slug: string, patch: Partial<PublicSitePost> = {}): PublicSitePost => ({
  slug,
  title: `Titel ${slug}`,
  excerpt: 'Kurz & gut',
  body: emptyArticleDoc(),
  coverImage: '',
  coverImageFocus: null,
  authorName: '',
  metaDescription: '',
  publishedAt: '2026-12-01T09:00:00.000Z',
  updatedAt: '2026-12-02T09:00:00.000Z',
  categories: [{ slug: 'verkehr', name: 'Verkehr' }],
  tags: [],
  ...patch,
});
const blog = {
  publicPosts: vi.fn(),
  publicArticle: vi.fn(),
  publicTerm: vi.fn(),
  hasPublicPosts: vi.fn(),
  publicBlogIndex: vi.fn(),
  publicPostsUseUnsplash: vi.fn(),
};
const unsplashCredits = vi.fn();
const formatArticles = vi.fn<NonNullable<SitePagesOptions['formatArticles']>>();
const chatbot = {
  view: vi.fn<(handle: string) => Promise<SiteChatView | null>>(),
  answer: vi.fn<(req: Request, res: Response, handle: string, title: string) => Promise<void>>(),
  bySlug: vi.fn<
    (slug: string) => Promise<{
      view: SiteChatView;
      slug: string;
      embedOrigins: readonly string[];
    } | null>
  >(),
  answerBot: vi.fn<(req: Request, res: Response, slug: string) => Promise<void>>(),
  vote: vi.fn<(req: Request, res: Response, handle: string) => Promise<void>>(),
  voteBot: vi.fn<(req: Request, res: Response, slug: string) => Promise<void>>(),
};
const BOT: SiteChatView = {
  name: 'Frag Anna',
  greeting: 'Hallo! Was willst du wissen?',
  suggestions: ['Was ist dein Plan für Radwege?'],
  launcher: true,
};
const UNSPLASH = 'https://images.unsplash.com/photo-1500000000000-abcdef123456?ixid=M3w1MDB8MHwx';

let dir: string;
let assets: ReturnType<typeof createSiteAssets>;
let server: Server;
let base = '';

const get = (
  path: string,
  headers: Record<string, string> = {},
  redirect: RequestRedirect = 'follow'
) => fetch(`${base}${path}`, { headers, redirect });

const rawGet = (path: string, headers: Record<string, string>) =>
  new Promise<{ status: number | null; headers: IncomingHttpHeaders; body: string }>(
    (resolve, reject) => {
      const port = (server.address() as AddressInfo).port;
      httpGet({ host: '127.0.0.1', port, path, headers }, (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk: string) => (body += chunk));
        res.on('end', () =>
          resolve({ status: res.statusCode ?? null, headers: res.headers, body })
        );
      }).on('error', reject);
    }
  );

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'site-pages-'));
  mkdirSync(join(dir, 'fonts'));
  writeFileSync(join(dir, 'site.css'), 'a{}');
  writeFileSync(join(dir, 'consent.js'), 'x');
  writeFileSync(join(dir, 'chat.js'), 'c');
  writeFileSync(join(dir, 'share.js'), 's');
  mkdirSync(join(dir, 'bot/.vite'), { recursive: true });
  writeFileSync(join(dir, 'bot/main-abc.js'), 'b');
  writeFileSync(join(dir, 'bot/main-abc.css'), 'b{}');
  writeFileSync(
    join(dir, 'bot/.vite/manifest.json'),
    JSON.stringify({ 'src/bot/main.tsx': { file: 'main-abc.js', css: ['main-abc.css'] } })
  );
  writeFileSync(join(dir, 'fonts/PTSans-Regular.woff2'), 'f');
  assets = createSiteAssets({
    css: join(dir, 'site.css'),
    consent: join(dir, 'consent.js'),
    chat: join(dir, 'chat.js'),
    share: join(dir, 'share.js'),
    botAppDir: join(dir, 'bot'),
    bundledFontsDir: join(dir, 'fonts'),
  });

  const app = express();
  app.set('trust proxy', true);
  // Stands in for the host gate, which sets the origin on an own domain.
  app.use((req, res, next) => {
    const own = req.headers['x-test-own-origin'];
    if (typeof own === 'string') res.locals[CUSTOM_ORIGIN_LOCAL] = own;
    next();
  });
  app.use(
    createSitePagesRouter({
      assets,
      origin: ORIGIN,
      reportEmail: 'meldung@gruenerator.eu',
      robots: 'noindex',
      loadSnapshot,
      blog,
      languages,
      unsplashCredits,
      formatArticles,
      customHostnameFor,
      loadPreview,
      previewFrameAncestors: FRAME_ANCESTORS,
      chatbot,
    })
  );
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) =>
    server.close((err) => (err ? reject(err) : resolve()))
  );
  rmSync(dir, { recursive: true, force: true });
  rmSync(cacheDir, { recursive: true, force: true });
});

beforeEach(() => {
  loadSnapshot.mockReset();
  loadSnapshot.mockResolvedValue(GERMAN);
  customHostnameFor.mockReset();
  customHostnameFor.mockReturnValue(null);
  loadPreview.mockReset();
  loadPreview.mockResolvedValue(null);
  blog.publicPosts.mockReset().mockResolvedValue({ posts: [], total: 0 });
  blog.publicArticle.mockReset().mockResolvedValue(null);
  blog.publicTerm.mockReset().mockResolvedValue(null);
  blog.hasPublicPosts.mockReset().mockResolvedValue(false);
  blog.publicBlogIndex.mockReset().mockResolvedValue({ posts: [], terms: [] });
  blog.publicPostsUseUnsplash.mockReset().mockResolvedValue(false);
  unsplashCredits.mockReset().mockResolvedValue({});
  formatArticles.mockReset().mockResolvedValue(null);
  languages
    .mockReset()
    .mockResolvedValue({ languages: [], translations: null, easyText: null, notice: true });
  chatbot.view.mockReset().mockResolvedValue(null);
  chatbot.answer.mockReset().mockImplementation(async (req, res) => {
    res.json({ asked: (req.body as { question?: unknown }).question });
  });
  chatbot.bySlug.mockReset().mockResolvedValue(null);
  chatbot.answerBot.mockReset().mockImplementation(async (req, res) => {
    res.json({ asked: (req.body as { question?: unknown }).question });
  });
  chatbot.vote.mockReset().mockImplementation(async (_req, res) => {
    res.status(204).end();
  });
  chatbot.voteBot.mockReset().mockImplementation(async (_req, res) => {
    res.status(204).end();
  });
});

describe('Sprachfassungen', () => {
  const versions = { languages: ['ar' as const, 'leichte-sprache' as const], notice: false };

  it('links the versions from the home page and lists them in the sitemap', async () => {
    languages.mockResolvedValue({ ...versions, translations: null, easyText: null });
    expect(await (await get('/anna')).text()).toContain('href="/anna/ar"');
    expect(await (await get('/anna/sitemap.xml')).text()).toContain('/anna/leichte-sprache</loc>');
  });

  it('serves a translation under the style hash of its own fonts', async () => {
    languages.mockResolvedValue({ ...versions, translations: {}, easyText: null });
    const res = await get('/anna/ar');
    const html = await res.text();
    expect(res.status).toBe(200);
    expect(html).toContain('dir="rtl"');
    const style = /<style>([^]*?)<\/style>/.exec(html)![1]!;
    expect(cspHash(style)).toBe(assets.styleHash('de-DE', 'ar'));
    expect(res.headers.get('content-security-policy')).toContain(assets.styleHash('de-DE', 'ar'));
  });

  it('serves the text in Leichter Sprache', async () => {
    languages.mockResolvedValue({ ...versions, translations: null, easyText: '# Anna\n\nHallo.' });
    const html = await (await get('/anna/leichte-sprache')).text();
    expect(html).toContain('Hallo.');
  });

  it('answers 404 for a language the Website does not have, without asking for other paths', async () => {
    languages.mockResolvedValue({ ...versions, translations: null, easyText: null });
    expect((await get('/anna/en')).status).toBe(404);
    languages.mockClear();
    expect((await get('/anna/xx')).status).toBe(404);
    expect(languages).not.toHaveBeenCalled();
  });

  it('a further page whose path is a language code keeps it', async () => {
    const [home] = GERMAN.sections.pages;
    loadSnapshot.mockResolvedValue({
      ...GERMAN,
      sections: {
        ...GERMAN.sections,
        pages: [home!, { ...GERMAN.sections.pages[1]!, slug: 'en', title: 'Engagement' }],
      },
    });
    expect(await (await get('/anna/en')).text()).toContain('Engagement');
  });
});

describe('Chatbot', () => {
  const ask = (path: string, body: string, headers: Record<string, string> = {}) =>
    fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body,
    });

  it('a Website without an answering Chatbot shows nothing of it and may not fetch', async () => {
    const res = await get('/anna');
    const html = await res.text();
    expect(html).not.toContain('data-site-chat');
    expect(html).not.toContain(assets.chat.href);
    expect(res.headers.get('content-security-policy')).not.toContain('connect-src');
    expect(await (await get('/anna/datenschutz')).text()).not.toContain('>Chatbot<');
    expect((await get('/anna/chat')).status).toBe(404);
  });

  it('every page carries the button, the script, a same-origin frame and the privacy paragraph', async () => {
    chatbot.view.mockResolvedValue(BOT);
    for (const path of ['/anna', '/anna/themen', '/anna/impressum']) {
      const res = await get(path);
      const html = await res.text();
      expect(html, path).toContain('data-site-chat-launcher');
      expect(html, path).toContain(`src="${assets.chat.href}"`);
      expect(html, path).toContain('href="/anna/chat"');
      expect(html, path).toContain('data-src="/anna/chat?embed=1"');
      // The page itself asks nothing: the framed chat does, so no token and no connect-src here.
      expect(html, path).not.toContain('sig');
      const csp = res.headers.get('content-security-policy');
      expect(csp, path).toContain("frame-src 'self' https://www.instagram.com;");
      expect(csp, path).not.toContain('connect-src');
    }
    expect(await (await get('/anna/datenschutz')).text()).toContain('>Chatbot<');
  });

  it('without the button only the chat page frames the chat', async () => {
    chatbot.view.mockResolvedValue({ ...BOT, launcher: false });
    const home = await get('/anna');
    expect(await home.text()).not.toContain(assets.chat.href);
    expect(home.headers.get('content-security-policy')).toContain(
      'frame-src https://www.instagram.com;'
    );
    const page = await get('/anna/chat');
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain('<iframe title="Frag Anna" src="/anna/chat?embed=1"');
    expect(html).not.toContain(assets.chat.href);
    expect(html).toContain(`href="${ORIGIN}/anna/chat"`);
    expect(page.headers.get('content-security-policy')).toContain("frame-src 'self'");
  });

  it('the framed chat is the chat app with the token, framed only by the Website', async () => {
    chatbot.view.mockResolvedValue({ ...BOT, token: '1800000000000.sig' });
    const res = await get('/anna/chat?embed=1');
    const html = await res.text();
    expect(res.status).toBe(200);
    expect(html).toContain(`src="${assets.botApp!.scriptSrc}"`);
    expect(html).toContain('"chatPath":"/anna/chat"');
    expect(html).toContain('href="/anna/datenschutz"');
    expect(html).toContain('"token":"1800000000000.sig"');
    // Without a colour of its own, the chat takes the Website's (de-DE: Tanne).
    expect(html).toMatch(/<html[^>]*data-accent="tanne"/);
    expect(res.headers.get('cache-control')).toBe('private, max-age=300');
    const csp = res.headers.get('content-security-policy');
    expect(csp).toContain("frame-ancestors 'self'");
    expect(csp).toContain("connect-src 'self';");
  });

  it('the framed chat links the Website e-mail as contact, its own link first', async () => {
    chatbot.view.mockResolvedValue({ ...BOT, token: '1800000000000.sig' });
    loadSnapshot.mockResolvedValue(snapshot({ contact_email: 'anna@beispiel.de' }));
    let html = await (await get('/anna/chat?embed=1')).text();
    expect(html).toContain('id="bot-contact" href="mailto:anna@beispiel.de"');
    expect(html).toContain('"hasContact":true');
    expect(html).toContain('<base target="_blank"/>');

    chatbot.view.mockResolvedValue({ ...BOT, token: 't', contact: 'https://anna.de/kontakt' });
    html = await (await get('/anna/chat?embed=1')).text();
    expect(html).toContain('id="bot-contact" href="https://anna.de/kontakt"');
  });

  it('serves the chat app files and nothing beside them', async () => {
    const js = await get(assets.botApp!.scriptSrc);
    expect(js.status).toBe(200);
    expect(js.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect((await get('/_site/bot/manifest.json')).status).toBe(404);
    expect((await get('/_site/bot/..%2Fsite.css')).status).toBe(404);
  });

  it('a page the Website already has at /chat keeps that path', async () => {
    chatbot.view.mockResolvedValue(BOT);
    loadSnapshot.mockResolvedValue(
      snapshot({
        sections: {
          pages: [
            { id: 'start', slug: '', title: '', blocks: [{ id: 'hero', type: 'hero' }] },
            {
              id: 'eigen',
              slug: 'chat',
              title: 'Mein Chat',
              blocks: [{ id: 'q', type: 'quote', text: 'Eigene Seite', author: 'A', role: '' }],
            },
          ],
        },
      })
    );
    expect(await (await get('/anna/chat')).text()).toContain('Eigene Seite');
  });

  it('a question goes to the Chatbot with the handle and the Website title', async () => {
    const res = await ask('/anna/chat', JSON.stringify({ question: 'Radwege?' }), {
      'sec-fetch-site': 'same-origin',
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ asked: 'Radwege?' });
    expect(chatbot.answer).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      'anna',
      'Anna Beispiel'
    );
  });

  it('refuses another site, an unknown Website and an oversized body without asking', async () => {
    const cross = await ask('/anna/chat', '{"question":"x"}', { 'sec-fetch-site': 'cross-site' });
    expect(cross.status).toBe(404);
    loadSnapshot.mockResolvedValueOnce(null);
    expect((await ask('/bert/chat', '{"question":"x"}')).status).toBe(404);
    const big = await ask('/anna/chat', JSON.stringify({ question: 'x'.repeat(20_000) }));
    expect(big.status).toBe(400);
    expect(big.headers.get('cache-control')).toBe('no-store');
    expect(chatbot.answer).not.toHaveBeenCalled();
  });

  describe('/bot/<slug>', () => {
    const found = (embedOrigins: string[] = []) => ({
      view: { ...BOT, token: '1800000000000.sig' },
      slug: 'frag-anna-aB12cD',
      embedOrigins,
    });

    it('renders the bare chat page with the token, no site chrome and a private cache', async () => {
      chatbot.bySlug.mockResolvedValue(found());
      const res = await get('/bot/frag-anna-aB12cD');
      const html = await res.text();
      expect(res.status).toBe(200);
      expect(html).toContain('"token":"1800000000000.sig"');
      expect(html).toContain('"chatPath":"/bot/frag-anna-aB12cD"');
      expect(html).toContain('href="/bot/frag-anna-aB12cD/datenschutz"');
      expect(html).toContain('<title>Frag Anna</title>');
      expect(html).toContain(`src="${assets.botApp!.scriptSrc}"`);
      expect(html).toContain(`href="${assets.botApp!.styleHref}"`);
      expect(html).not.toContain(assets.chat.href);
      expect(res.headers.get('cache-control')).toBe('private, max-age=300');
    });

    it('takes the colour and the theme of the embedding page', async () => {
      chatbot.bySlug.mockResolvedValue({ ...found(), view: { ...found().view, accent: 'klee' } });
      const dark = await (await get('/bot/frag-anna-aB12cD?theme=dark')).text();
      expect(dark).toMatch(/<html[^>]*data-accent="klee"/);
      expect(dark).toMatch(/<html[^>]*data-theme="dark"/);
      const auto = await (await get('/bot/frag-anna-aB12cD?theme=auto')).text();
      expect(auto).not.toContain('data-theme=');
      expect(auto).toContain('"theme":"auto"');
      expect(await (await get('/bot/frag-anna-aB12cD?theme=pink')).text()).toContain(
        '"theme":"light"'
      );
    });

    it('serves embed.js for other pages: settings baked in, loadable cross-origin', async () => {
      chatbot.bySlug.mockResolvedValue(found(['https://anna.example', 'javascript:alert(1)']));
      const res = await get('/bot/frag-anna-aB12cD/embed.js?theme=dark&open=1');
      const js = await res.text();
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toContain('text/javascript');
      expect(res.headers.get('cross-origin-resource-policy')).toBe('cross-origin');
      expect(js).toContain(`"src":"${ORIGIN}/bot/frag-anna-aB12cD?theme=dark"`);
      expect(js).toContain('"origins":["https://anna.example"]');
      expect(js).toContain('"open":true');
      expect(js).not.toContain('token');
      chatbot.bySlug.mockResolvedValue(null);
      const gone = await get('/bot/frag-anna-aB12cD/embed.js');
      expect(gone.status).toBe(404);
      expect(gone.headers.get('content-type')).toContain('text/javascript');
    });

    it('frames only from the listed origins, none without any', async () => {
      chatbot.bySlug.mockResolvedValue(found());
      const none = await get('/bot/frag-anna-aB12cD');
      expect(none.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
      expect(none.headers.get('content-security-policy')).toContain("connect-src 'self';");
      chatbot.bySlug.mockResolvedValue(
        found(['https://anna.example', 'https://x.example:8443', 'javascript:alert(1)'])
      );
      const some = await get('/bot/frag-anna-aB12cD');
      const csp = some.headers.get('content-security-policy')!;
      expect(csp).toContain('frame-ancestors https://anna.example https://x.example:8443');
      expect(csp).not.toContain('javascript');
      expect(some.headers.get('x-frame-options')).toBeNull();
    });

    it('serves the privacy page as a draft with the chatbot section', async () => {
      chatbot.bySlug.mockResolvedValue(found());
      const html = await (await get('/bot/frag-anna-aB12cD/datenschutz')).text();
      expect(html).toContain('>Chatbot<');
      expect(html).toContain('Entwurf');
      expect(html).toContain('href="/bot/frag-anna-aB12cD"');
    });

    it('redirects a non-canonical slug, 404s an unknown one and 503s a failing lookup', async () => {
      chatbot.bySlug.mockResolvedValue(found());
      const moved = await get('/bot/alter-name-ab12cd', {}, 'manual');
      expect(moved.status).toBe(301);
      expect(moved.headers.get('location')).toBe('/bot/frag-anna-aB12cD');
      chatbot.bySlug.mockResolvedValue(null);
      expect((await get('/bot/nope-zzzzzz')).status).toBe(404);
      expect((await get('/bot/Gro%C3%9F')).status).toBe(404);
      chatbot.bySlug.mockRejectedValue(new Error('db down'));
      const down = await get('/bot/frag-anna-aB12cD');
      expect(down.status).toBe(503);
      expect(down.headers.get('cache-control')).toBe('no-store');
    });

    it('a question goes to the Chatbot by slug; another site is refused', async () => {
      const ok = await ask('/bot/frag-anna-aB12cD', JSON.stringify({ question: 'Hi?' }), {
        'sec-fetch-site': 'same-origin',
      });
      expect(await ok.json()).toEqual({ asked: 'Hi?' });
      expect(chatbot.answerBot).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        'frag-anna-aB12cD'
      );
      const cross = await ask('/bot/frag-anna-aB12cD', '{"question":"x"}', {
        'sec-fetch-site': 'cross-site',
      });
      expect(cross.status).toBe(404);
      chatbot.answerBot.mockRejectedValueOnce(new Error('db down'));
      expect((await ask('/bot/frag-anna-aB12cD', '{"question":"x"}')).status).toBe(503);
    });
  });

  it('a thumb goes to the Chatbot of the Website or of the slug; another site is refused', async () => {
    const own = await ask('/anna/chat/vote', '{"vote":"helpful"}', {
      'sec-fetch-site': 'same-origin',
    });
    expect(own.status).toBe(204);
    expect(chatbot.vote).toHaveBeenCalledWith(expect.anything(), expect.anything(), 'anna');
    const bot = await ask('/bot/frag-anna-aB12cD/vote', '{"vote":"not_helpful"}');
    expect(bot.status).toBe(204);
    expect(chatbot.voteBot).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      'frag-anna-aB12cD'
    );
    const cross = await ask('/anna/chat/vote', '{"vote":"helpful"}', {
      'sec-fetch-site': 'cross-site',
    });
    expect(cross.status).toBe(404);
    chatbot.voteBot.mockRejectedValueOnce(new Error('db down'));
    expect((await ask('/bot/frag-anna-aB12cD/vote', '{"vote":"helpful"}')).status).toBe(503);
    expect(chatbot.answer).not.toHaveBeenCalled();
  });

  it('serves the chat script under its version', async () => {
    const res = await get(assets.chat.href);
    expect(res.headers.get('content-type')).toBe('text/javascript; charset=utf-8');
    expect(await res.text()).toBe('c');
  });
});

describe('Unsplash photos', () => {
  const WITH_UNSPLASH = snapshot({ profile_image: UNSPLASH });

  it('credits the photographer at the photo and loads it from Unsplash', async () => {
    loadSnapshot.mockResolvedValue(WITH_UNSPLASH);
    unsplashCredits.mockResolvedValue({
      [UNSPLASH]: {
        photographer: 'Ada Lens',
        profileUrl: 'https://unsplash.com/@ada?utm_source=gruenerator',
      },
    });
    const res = await get('/anna');
    const html = await res.text();
    expect(res.headers.get('content-security-policy')).toContain(
      "img-src 'self' https://images.unsplash.com;"
    );
    expect(unsplashCredits).toHaveBeenCalledWith(new Set([UNSPLASH]));
    expect(html).toContain(`${UNSPLASH}&amp;w=800&amp;fm=webp`);
    expect(html).toContain('>Ada Lens</a>');
    expect(html).toContain('og:image" content="https://images.unsplash.com/');
  });

  it('asks for no credits on a page without Unsplash photos', async () => {
    await get('/anna');
    expect(unsplashCredits).not.toHaveBeenCalled();
  });

  it('names Unsplash in the privacy policy only when the site or an article uses it', async () => {
    expect(await (await get('/anna/datenschutz')).text()).not.toContain('Fotos von Unsplash');
    blog.publicPostsUseUnsplash.mockResolvedValue(true);
    expect(await (await get('/anna/datenschutz')).text()).toContain('Fotos von Unsplash');
    blog.publicPostsUseUnsplash.mockResolvedValue(false);
    loadSnapshot.mockResolvedValue(WITH_UNSPLASH);
    const html = await (await get('/anna/datenschutz')).text();
    expect(html).toContain('Fotos von Unsplash');
    expect(html).not.toContain('keine Verbindung zu anderen Anbietern');
  });
});

describe('blog', () => {
  const eleven = Array.from({ length: 11 }, (_, i) => post(`a${i + 1}`));

  it('a Website without articles has no blog, feed or menu entry', async () => {
    for (const p of [
      '/anna/blog',
      '/anna/blog/feed.xml',
      '/anna/blog/x',
      '/anna/blog/kategorie/x',
    ]) {
      expect((await get(p)).status, p).toBe(404);
    }
    expect(await (await get('/anna')).text()).not.toContain('href="/anna/blog"');
  });

  it('links the blog from the home page once an article is online', async () => {
    blog.hasPublicPosts.mockResolvedValue(true);
    expect(await (await get('/anna')).text()).toContain('href="/anna/blog"');
  });

  it('pages the overview and refuses pages that do not exist', async () => {
    blog.publicPosts.mockImplementation(async (_h: string, o: { offset?: number }) => ({
      posts: eleven.slice(o.offset ?? 0, (o.offset ?? 0) + 10),
      total: 11,
    }));
    const first = await get('/anna/blog');
    expect(first.status).toBe(200);
    expect(first.headers.get('content-security-policy')).toBe(siteCsp(assets.styleHash('de-DE')));
    expect(await first.text()).toContain('href="/anna/blog?seite=2"');
    const second = await (await get('/anna/blog?seite=2')).text();
    expect(second).toContain('Titel a11');
    expect(blog.publicPosts).toHaveBeenLastCalledWith('anna', { limit: 10, offset: 10 });
    for (const q of ['?seite=1', '?seite=0', '?seite=x', '?seite=3']) {
      expect((await get(`/anna/blog${q}`)).status, q).toBe(404);
    }
  });

  it('serves an archive only for a used term', async () => {
    blog.publicPosts.mockResolvedValue({ posts: [post('a1')], total: 1 });
    expect((await get('/anna/blog/schlagwort/radweg')).status).toBe(404);
    blog.publicTerm.mockResolvedValue({ slug: 'verkehr', name: 'Verkehr' });
    const res = await get('/anna/blog/kategorie/verkehr');
    expect(res.status).toBe(200);
    expect(blog.publicTerm).toHaveBeenLastCalledWith('anna', 'category', 'verkehr');
    expect(blog.publicPosts).toHaveBeenLastCalledWith('anna', {
      limit: 10,
      offset: 0,
      term: { kind: 'category', slug: 'verkehr' },
    });
  });

  it('serves an article and 404s an unknown one', async () => {
    expect((await get('/anna/blog/unbekannt')).status).toBe(404);
    blog.publicArticle.mockResolvedValue({ post: post('a2'), older: post('a3'), newer: null });
    const res = await get('/anna/blog/a2');
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('<link rel="canonical" href="https://grsites.de/anna/blog/a2"/>');
    expect(html).toContain('href="/anna/blog/a3"');
  });

  it('the feed is RSS with absolute links and escaped text', async () => {
    blog.publicPosts.mockResolvedValue({ posts: [post('a1')], total: 1 });
    const res = await get('/anna/blog/feed.xml');
    expect(res.headers.get('content-type')).toBe('application/rss+xml; charset=utf-8');
    const xml = await res.text();
    expect(xml).toContain('<link>https://grsites.de/anna/blog/a1</link>');
    expect(xml).toContain('<description>Kurz &amp; gut</description>');
    expect(xml).toContain('<language>de-de</language>');
  });

  it('the sitemap lists pages, articles and archives', async () => {
    blog.publicBlogIndex.mockResolvedValue({
      posts: [{ slug: 'a1', updatedAt: '2026-12-02T09:00:00.000Z' }],
      terms: [{ kind: 'tag', slug: 'radweg' }],
    });
    const res = await get('/anna/sitemap.xml');
    expect(res.headers.get('content-type')).toBe('application/xml; charset=utf-8');
    const xml = await res.text();
    expect(xml).toContain('<loc>https://grsites.de/anna</loc>');
    expect(xml).toContain('<loc>https://grsites.de/anna/blog</loc>');
    expect(xml).toContain(
      '<url><loc>https://grsites.de/anna/blog/a1</loc><lastmod>2026-12-02T09:00:00.000Z</lastmod></url>'
    );
    expect(xml).toContain('<loc>https://grsites.de/anna/blog/schlagwort/radweg</loc>');
  });

  it('sends blog paths to the own domain, query kept', async () => {
    customHostnameFor.mockReturnValue('www.anna.de');
    const res = await get('/anna/blog?seite=2', {}, 'manual');
    expect(res.headers.get('location')).toBe('https://www.anna.de/blog?seite=2');
  });
});

describe('own domains', () => {
  it('grsites.de/<handle> sends visitors to the connected domain, per page', async () => {
    customHostnameFor.mockReturnValue('www.anna.de');
    const home = await get('/anna', {}, 'manual');
    expect(home.status).toBe(302);
    expect(home.headers.get('location')).toBe('https://www.anna.de/');
    expect(home.headers.get('cache-control')).toBe('public, max-age=300');
    const imprint = await get('/anna/impressum', {}, 'manual');
    expect(imprint.headers.get('location')).toBe('https://www.anna.de/impressum');
    const further = await get('/anna/themen', {}, 'manual');
    expect(further.headers.get('location')).toBe('https://www.anna.de/themen');
  });

  it('on the own domain it renders with that origin and links without the handle', async () => {
    customHostnameFor.mockReturnValue('www.anna.de');
    const res = await get('/anna', { 'x-test-own-origin': 'https://www.anna.de' });
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('<link rel="canonical" href="https://www.anna.de/"/>');
    expect(html).toContain('href="/impressum"');
    expect(html).not.toContain('href="/anna/impressum"');
  });

  it('a further page on the own domain gets its root path as canonical', async () => {
    customHostnameFor.mockReturnValue('www.anna.de');
    const res = await get('/anna/themen', { 'x-test-own-origin': 'https://www.anna.de' });
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('<link rel="canonical" href="https://www.anna.de/themen"/>');
    expect(html).not.toContain('href="/anna/themen"');
  });
});

describe('site pages', () => {
  it('serves a published site with CSP, ETag and a short cache', async () => {
    const res = await get('/anna');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(res.headers.get('content-security-policy')).toBe(siteCsp(assets.styleHash('de-DE')));
    expect(res.headers.get('cache-control')).toBe('public, max-age=60, must-revalidate');
    expect(res.headers.get('etag')).toMatch(/^"[A-Za-z0-9_-]{27}"$/);
    expect(res.headers.get('set-cookie')).toBeNull();
    expect(loadSnapshot).toHaveBeenCalledWith('anna');
  });

  it('the CSP style hash matches the inline font-face style', async () => {
    const html = await (await get('/anna')).text();
    const style = /<style>([\s\S]*?)<\/style>/.exec(html)![1]!;
    expect((await get('/anna')).headers.get('content-security-policy')).toContain(cspHash(style));
  });

  it('an Austrian site gets the Austrian style hash', async () => {
    loadSnapshot.mockResolvedValue(AUSTRIAN);
    const res = await get('/anna');
    expect(res.headers.get('content-security-policy')).toBe(siteCsp(assets.styleHash('de-AT')));
    const style = /<style>([\s\S]*?)<\/style>/.exec(await res.text())![1]!;
    expect(cspHash(style)).toBe(assets.styleHash('de-AT'));
  });

  // fetch adds `Cache-Control: no-cache` to a conditional request, which makes every
  // response stale; a browser revalidating does not, so these go through node:http.
  it('answers 304 to a matching If-None-Match', async () => {
    const etag = (await get('/anna')).headers.get('etag')!;
    const res = await rawGet('/anna', { 'if-none-match': etag });
    expect(res.status).toBe(304);
    expect(res.body).toBe('');
    expect(res.headers.etag).toBe(etag);
    expect(res.headers['cache-control']).toBe('public, max-age=60, must-revalidate');
  });

  it('a changed site answers 200 to the old ETag', async () => {
    const etag = (await get('/anna')).headers.get('etag')!;
    loadSnapshot.mockResolvedValue(snapshot({ site_title: 'Anna Neu' }));
    const res = await rawGet('/anna', { 'if-none-match': etag });
    expect(res.status).toBe(200);
    expect(res.headers.etag).not.toBe(etag);
  });

  it('a site gone since the first visit answers 404 to the conditional request', async () => {
    const etag = (await get('/anna')).headers.get('etag')!;
    loadSnapshot.mockResolvedValueOnce(null);
    expect((await get('/anna', { 'if-none-match': etag })).status).toBe(404);
  });

  it('serves impressum and datenschutz', async () => {
    for (const doc of ['impressum', 'datenschutz']) {
      const res = await get(`/anna/${doc}`);
      expect(res.status).toBe(200);
      expect(await res.text()).toContain(`<link rel="canonical" href="${ORIGIN}/anna/${doc}"`);
    }
  });

  it('serves a further page by its slug', async () => {
    const res = await get('/anna/themen');
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain(`<link rel="canonical" href="${ORIGIN}/anna/themen"`);
    expect(html).toContain('Unsere Themen');
    expect(res.headers.get('etag')).toBeTruthy();
  });

  it('an unknown or hidden slug is 404, and the home page is no slug', async () => {
    for (const p of ['/anna/gibtsnicht', '/anna/Themen', '/anna/start']) {
      const res = await get(p);
      expect(res.status, p).toBe(404);
      expect(res.headers.get('cache-control'), p).toBe('no-store');
    }
  });

  it('impressum still wins over the slug route', async () => {
    const html = await (await get('/anna/impressum')).text();
    expect(html).toContain(`href="${ORIGIN}/anna/impressum"`);
    expect(html).not.toContain('Unsere Themen');
  });

  it('an upper-case handle redirects a subpage to its canonical path', async () => {
    const res = await get('/Anna/themen', {}, 'manual');
    expect(res.status).toBe(301);
    expect(res.headers.get('location')).toBe('/anna/themen');
    expect(loadSnapshot).not.toHaveBeenCalled();
  });

  it('links the stylesheet and consent script under the served versions', async () => {
    const html = await (await get('/anna')).text();
    expect(html).toContain(`href="${assets.stylesheet.href}"`);
    expect(html).toContain(`src="${assets.consent.href}"`);
  });

  it('unknown names are 404 with no-store', async () => {
    loadSnapshot.mockResolvedValueOnce(null);
    const res = await get('/bert');
    expect(res.status).toBe(404);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('content-security-policy')).toBe(SITE_BARE_CSP);
    expect(await res.text()).toBe(
      '<!DOCTYPE html><html lang="de"><meta charset="utf-8"><title>Nicht gefunden</title><p>Diese Website gibt es nicht.</p></html>'
    );
  });

  it('odd paths are 404 without a lookup', async () => {
    const reference = await (await get('/_x')).text();
    for (const p of [
      '/',
      '/impressum',
      '/admin',
      '/_x',
      '/ab',
      `/${'a'.repeat(300)}`,
      '/anna/impressum/x',
      '/anna%2Fimpressum',
      '/anna/../admin',
      '/index.html',
      '/%E0%A4%A',
      '/_site/site.css',
    ]) {
      const res = await get(p);
      expect(res.status, p).toBe(404);
      expect(res.headers.get('cache-control'), p).toBe('no-store');
      expect(await res.text(), p).toBe(reference);
    }
    expect(loadSnapshot).not.toHaveBeenCalled();
  });

  it('an upper-case handle redirects to its canonical address', async () => {
    const res = await get('/Anna/impressum', {}, 'manual');
    expect(res.status).toBe(301);
    expect(res.headers.get('location')).toBe('/anna/impressum');
    expect(res.headers.get('cache-control')).toBe('public, max-age=60');
    expect(loadSnapshot).not.toHaveBeenCalled();
  });

  it('a failing lookup is a 500 with no-store', async () => {
    loadSnapshot.mockRejectedValueOnce(new Error('connection refused at /secret/path.ts:12'));
    const res = await get('/anna');
    expect(res.status).toBe(500);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('content-security-policy')).toBe(SITE_BARE_CSP);
    expect(res.headers.get('content-type')).toBe('text/plain; charset=utf-8');
    expect(await res.text()).toBe('Die Website ist gerade nicht erreichbar.');
  });

  it('an error that merely carries status 400 stays a 500', async () => {
    loadSnapshot.mockRejectedValueOnce(Object.assign(new Error('bad'), { status: 400 }));
    expect((await get('/anna')).status).toBe(500);
  });

  it('links point at the configured origin whatever the request host says', async () => {
    loadSnapshot.mockResolvedValue(WITH_PROFILE);
    for (const headers of [
      { host: 'attacker.example' },
      { 'x-forwarded-host': 'attacker.example', 'x-forwarded-proto': 'http' },
      { host: 'evil_host' },
    ]) {
      const res = await rawGet('/anna', headers);
      expect(res.status, JSON.stringify(headers)).toBe(200);
      expect(res.body).toContain(`<link rel="canonical" href="${ORIGIN}/anna"`);
      expect(res.body).toContain(`<meta property="og:image" content="${ORIGIN}${STOCK}`);
      expect(res.body).not.toContain('attacker.example');
      expect(res.body).not.toContain('evil_host');
    }
  });

  it('serves the stylesheet immutably under its version', async () => {
    const current = await get(assets.stylesheet.href);
    expect(current.status).toBe(200);
    expect(current.headers.get('content-type')).toBe('text/css; charset=utf-8');
    expect(current.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect(current.headers.get('content-security-policy')).toBe(SITE_BARE_CSP);
    expect(await current.text()).toBe('a{}');

    const stale = await get('/_site/site.000000000000.css');
    expect(stale.status).toBe(200);
    expect(stale.headers.get('cache-control')).toBe('public, max-age=60');
    expect(await stale.text()).toBe('a{}');

    const consent = await get(assets.consent.href);
    expect(consent.headers.get('content-type')).toBe('text/javascript; charset=utf-8');
    expect(consent.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');

    for (const p of [
      '/_site/site.css',
      `/_site/site.${assets.consent.version}.js`,
      `/_site/consent.${assets.consent.version}.css`,
      '/_site/site.ABCDEF012345.css',
    ])
      expect((await get(p)).status, p).toBe(404);
  });

  it('serves site fonts and refuses the rest', async () => {
    const font = await get('/_site/fonts/PTSans-Regular.woff2');
    expect(font.status).toBe(200);
    expect(font.headers.get('cache-control')).toBe('public, max-age=604800');
    expect(await font.text()).toBe('f');
    expect((await get('/_site/fonts/Foo.woff2')).status).toBe(404);
    expect((await get('/_site/fonts/GothamNarrow-Book.woff2')).status).toBe(404);
    expect((await get('/_site/fonts/%2e%2e%2fsite.css')).status).toBe(404);
  });

  it('stock images load without a session', async () => {
    loadSnapshot.mockResolvedValue(WITH_HERO);
    expect(await (await get('/anna')).text()).toContain(`/api/image-picker/stock-image/${LARGEST}`);
    const res = await get(`/api/image-picker/stock-image/${LARGEST}?w=800&fmt=webp`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/webp');
    expect((await get('/api/image-picker/stock-image/nope-unsplash.jpg')).status).toBe(404);
  }, 30_000);

  it('German sites link the sunflower icon, Austrian ones none, and /favicon.ico never 404s (#6187)', async () => {
    expect(await (await get('/anna')).text()).toContain(
      '<link rel="icon" type="image/svg+xml" href="/_site/favicon.svg"/>'
    );
    loadSnapshot.mockResolvedValue(AUSTRIAN);
    expect(await (await get('/anna')).text()).not.toContain('rel="icon"');

    const icon = await get('/_site/favicon.svg');
    expect(icon.status).toBe(200);
    expect(icon.headers.get('content-type')).toBe('image/svg+xml; charset=utf-8');
    expect(await icon.text()).toMatch(/^<svg [^>]*>.*<\/svg>$/);
    expect((await get('/favicon.ico')).status).toBe(204);
  });

  it('robots.txt allows crawling', async () => {
    const res = await get('/robots.txt');
    expect(res.headers.get('content-type')).toBe('text/plain; charset=utf-8');
    expect(res.headers.get('content-security-policy')).toBe(SITE_BARE_CSP);
    expect(await res.text()).toBe('User-agent: *\nAllow: /\n');
  });
});

describe('draft preview', () => {
  it('renders the draft home page, never cached, framed only by the Grünerator', async () => {
    loadPreview.mockResolvedValue({
      handle: 'anna',
      snapshot: snapshot({ site_title: 'Anna Entwurf' }),
    });
    const res = await get('/_site/vorschau/tok.sig');
    expect(res.status).toBe(200);
    expect(loadPreview).toHaveBeenCalledWith('tok.sig');
    expect(loadSnapshot).not.toHaveBeenCalled();
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    expect(res.headers.get('referrer-policy')).toBe('no-referrer');
    const csp = res.headers.get('content-security-policy');
    expect(csp).toBe(siteCsp(assets.styleHash('de-DE'), FRAME_ANCESTORS));
    expect(csp).toContain('frame-ancestors https://gruenerator.eu tauri://localhost');
    const html = await res.text();
    expect(html).toContain('Anna Entwurf');
    expect(html).toContain('noindex');
  });

  it('an unknown or expired token is the plain 404, unframeable', async () => {
    const res = await get('/_site/vorschau/expired.sig');
    expect(res.status).toBe(404);
    expect(res.headers.get('content-security-policy')).toBe(SITE_BARE_CSP);
  });

  it('a published page keeps refusing every frame', async () => {
    const res = await get('/anna');
    expect(res.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
  });
});

describe('Chatbot without the chat app build', () => {
  let noBotServer: Server;
  let noBotBase = '';

  beforeAll(async () => {
    const noBotAssets = createSiteAssets({
      css: join(dir, 'site.css'),
      consent: join(dir, 'consent.js'),
      chat: join(dir, 'chat.js'),
      share: join(dir, 'share.js'),
      botAppDir: join(dir, 'missing-bot'),
      bundledFontsDir: join(dir, 'fonts'),
    });
    expect(noBotAssets.botApp).toBeNull();
    const app = express();
    app.use(
      createSitePagesRouter({
        assets: noBotAssets,
        origin: ORIGIN,
        reportEmail: 'meldung@gruenerator.eu',
        robots: 'noindex',
        loadSnapshot,
        blog,
        unsplashCredits,
        customHostnameFor,
        loadPreview,
        previewFrameAncestors: FRAME_ANCESTORS,
        chatbot,
      })
    );
    noBotServer = createServer(app);
    await new Promise<void>((resolve) => noBotServer.listen(0, '127.0.0.1', resolve));
    noBotBase = `http://127.0.0.1:${(noBotServer.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) =>
      noBotServer.close((err) => (err ? reject(err) : resolve()))
    );
  });

  it('/bot/<slug> and the framed chat answer 503, uncached and with the bare CSP', async () => {
    chatbot.view.mockResolvedValue(BOT);
    chatbot.bySlug.mockResolvedValue({
      view: { ...BOT, token: '1800000000000.sig' },
      slug: 'frag-anna-aB12cD',
      embedOrigins: [],
    });
    for (const path of ['/bot/frag-anna-aB12cD', '/anna/chat?embed=1']) {
      const res = await fetch(`${noBotBase}${path}`);
      expect(res.status, path).toBe(503);
      expect(res.headers.get('cache-control'), path).toBe('no-store');
      expect(res.headers.get('content-security-policy'), path).toBe(SITE_BARE_CSP);
    }
  });

  it('the Website and its privacy page keep working', async () => {
    chatbot.view.mockResolvedValue(BOT);
    for (const path of ['/anna', '/anna/datenschutz']) {
      expect((await fetch(`${noBotBase}${path}`)).status, path).toBe(200);
    }
  });
});

describe('business cards and link pages', () => {
  const form = (format: Record<string, unknown>, patch: Record<string, unknown> = {}) =>
    snapshot({
      sections: {
        format,
        pages: [{ id: 'start', slug: '', title: '', blocks: [{ id: 'hero', type: 'hero' }] }],
      },
      ...patch,
    });
  const CARD = form(
    { kind: 'card', design: 'karte', address: 'Weg 1' },
    { contact_phone: '+49 170 1' }
  );
  const LINKS = form({ kind: 'links', design: 'klar' });

  /** The policy of a page names the hash of the `<style>` the page carries. */
  async function expectStyleAllowed(res: globalThis.Response): Promise<string> {
    const html = await res.text();
    const style = /<style[^>]*>([\s\S]*?)<\/style>/.exec(html)![1]!;
    expect(res.headers.get('content-security-policy')).toContain(cspHash(style));
    return html;
  }

  it('serves the contact file of a card', async () => {
    loadSnapshot.mockResolvedValue(CARD);
    const res = await get('/anna/kontakt.vcf');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/vcard; charset=utf-8');
    const card = await res.text();
    expect(card).toContain('N:Beispiel;Anna;;;\r\n');
    expect(card).toContain('TEL:+49 170 1\r\n');
    expect(card).toContain(`URL:${ORIGIN}/anna\r\n`);
  });

  it.each([
    ['a website', GERMAN],
    ['a link page', LINKS],
  ])('has no contact file for %s', async (_what, shown) => {
    loadSnapshot.mockResolvedValue(shown);
    expect((await get('/anna/kontakt.vcf')).status).toBe(404);
  });

  it('serves the contact file at the root of an own domain and sends visitors there', async () => {
    loadSnapshot.mockResolvedValue(CARD);
    const own = await get('/anna/kontakt.vcf', { 'x-test-own-origin': 'https://www.anna.de' });
    expect(await own.text()).toContain('URL:https://www.anna.de/\r\n');
    customHostnameFor.mockReturnValue('www.anna.de');
    const res = await get('/anna/kontakt.vcf', {}, 'manual');
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('https://www.anna.de/kontakt.vcf');
  });

  it('gives a card the share script and never a chatbot', async () => {
    loadSnapshot.mockResolvedValue(CARD);
    chatbot.view.mockResolvedValue(BOT);
    const res = await get('/anna');
    const html = await expectStyleAllowed(res);
    expect(html).toContain(`src="${assets.share.href}"`);
    expect(html).not.toContain(assets.chat.href);
    expect(chatbot.view).not.toHaveBeenCalled();
    expect((await get('/anna/chat')).status).toBe(404);
    expect((await get('/anna/chat?embed=1')).status).toBe(404);
  });

  it('serves the share script for good', async () => {
    const res = await get(assets.share.href);
    expect(res.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect(await res.text()).toBe('s');
  });

  it('keeps the chatbot on a link page', async () => {
    loadSnapshot.mockResolvedValue(LINKS);
    chatbot.view.mockResolvedValue(BOT);
    expect(await (await get('/anna')).text()).toContain(assets.chat.href);
  });

  it('loads the articles of a link page and allows its style', async () => {
    loadSnapshot.mockResolvedValue(LINKS);
    await expectStyleAllowed(await get('/anna'));
    expect(formatArticles).toHaveBeenCalledWith(
      { handle: 'anna', atRoot: false, origin: ORIGIN },
      { kind: 'links', design: 'klar' }
    );
  });

  it('allows the style of the legal pages of a form, which have no Raleway', async () => {
    loadSnapshot.mockResolvedValue(LINKS);
    await expectStyleAllowed(await get('/anna/impressum'));
    expect(formatArticles).not.toHaveBeenCalled();
  });

  it('names Unsplash in the privacy policy when an article of the source shows a photo', async () => {
    loadSnapshot.mockResolvedValue(LINKS);
    formatArticles.mockResolvedValue({
      posts: [post('a1', { coverImage: UNSPLASH })],
      indexHref: `${ORIGIN}/quelle/blog`,
      postHref: (slug) => `${ORIGIN}/quelle/blog/${slug}`,
    });
    expect(await (await get('/anna/datenschutz')).text()).toContain('Unsplash');
  });

  it('renders the preview of a form like the public page', async () => {
    loadPreview.mockResolvedValue({ handle: 'anna', snapshot: LINKS });
    const res = await get('/_site/vorschau/token');
    const html = await expectStyleAllowed(res);
    expect(html).toContain(`src="${assets.share.href}"`);
    expect(formatArticles).toHaveBeenCalledWith(
      { handle: 'anna', atRoot: false, origin: ORIGIN },
      { kind: 'links', design: 'klar' }
    );
  });
});
