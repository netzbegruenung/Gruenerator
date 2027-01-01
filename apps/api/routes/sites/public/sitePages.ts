import { createHash } from 'node:crypto';

import {
  checkSiteHandle,
  collectUnsplashUrls,
  normalizeChatbotContact,
  type PublishedSiteSnapshot,
  SITE_BLOG_FEED_SIZE,
  SITE_BLOG_PAGE_SIZE,
  SITE_CHATBOT_LOCALE_ACCENT,
  SITE_CHATBOT_MESSAGES,
  type SiteChatbotTheme,
  siteChatbotThemeSchema,
  SITE_EASY_LANGUAGE,
  siteLanguageSchema,
  type SiteTermKind,
  type SiteVersionLanguage,
  siteVersionLanguageSchema,
  type UnsplashCredits,
} from '@gruenerator/contracts';
import {
  botEmbedScript,
  formatUsesRaleway,
  renderBotPage,
  renderSitePage,
  SITE_FAVICON_PATH,
  SITE_FAVICON_SVG,
  type SiteChatView,
  type SiteFormatArticles,
  sitePaths,
  type RenderSitePageInput,
} from '@gruenerator/sites-design/server';
import {
  type ErrorRequestHandler,
  json,
  type Request,
  type RequestHandler,
  type Response,
  Router,
} from 'express';

import { type PublicBlog } from '../../../services/sites/blog/publicBlog.js';
import { type loadFormatArticles } from '../../../services/sites/formatArticles.js';
import { easyTextOf } from '../../../services/sites/languages/easyText.js';
import { type PublicSiteLanguages } from '../../../services/sites/languages/languageVersions.js';
import { translateSnapshot } from '../../../services/sites/languages/siteTexts.js';
import { SITE_PREVIEW_PATH, type SitePreview } from '../../../services/sites/sitePreview.js';
import { buildVcard } from '../../../services/sites/vcard.js';
import { createLogger } from '../../../utils/logger.js';
import { stockImageHandler } from '../../image/stockImage.js';

import { renderBlogFeed, renderSitemap } from './blogFeeds.js';
import { BOT_APP_PREFIX, siteFontUrl, type SiteAssets } from './siteAssets.js';
import { createSitesReadLimiter, SITE_BARE_CSP, siteCsp } from './siteSecurity.js';

const log = createLogger('sitePages');

const ASSET_PATTERN = /^(?:(site)\.([0-9a-f]{12})\.css|(consent|chat|share)\.([0-9a-f]{12})\.js)$/;
/** The Chatbot's page and question address under a Website (`sitePaths(...).chat`). */
const CHAT_SLUG = 'chat';
const NOT_FOUND_HTML =
  '<!DOCTYPE html><html lang="de"><meta charset="utf-8"><title>Nicht gefunden</title><p>Diese Website gibt es nicht.</p></html>';

type SitePaths = ReturnType<typeof sitePaths>;

/** `<name>-<suffix>` as the slug builder makes it; anything else is no Chatbot address. */
const BOT_SLUG = /^[A-Za-z0-9-]{1,80}$/;
const EMBED_ORIGIN = /^https?:\/\/[a-z0-9.-]+(:\d+)?$/;
/** `?theme=` of an embedding page; anything else is light. */
function themeOf(req: Request): SiteChatbotTheme {
  const parsed = siteChatbotThemeSchema.safeParse(req.query.theme);
  return parsed.success ? parsed.data : 'light';
}

const UNAVAILABLE_HTML =
  '<!DOCTYPE html><html lang="de"><meta charset="utf-8"><title>Nicht erreichbar</title><p>Der Chatbot ist gerade nicht verfügbar.</p></html>';

export interface SitePagesOptions {
  assets: SiteAssets;
  origin: string;
  reportEmail: string;
  robots: 'index' | 'noindex';
  loadSnapshot: (handle: string) => Promise<PublishedSiteSnapshot | null>;
  /** The published articles of a Website (`services/sites/blog/publicBlog.ts`). */
  blog: PublicBlog;
  /** The articles of a link page (`services/sites/formatArticles.ts`); absent: none. */
  formatArticles?: typeof loadFormatArticles;
  /** The language versions of a one-pager (`services/sites/languages`); absent: none. */
  languages?: (
    handle: string,
    snapshot: PublishedSiteSnapshot,
    wanted: SiteVersionLanguage | null
  ) => Promise<PublicSiteLanguages>;
  /** Credits of the Unsplash photos a page shows (`services/unsplash/unsplashPhotos.ts`). */
  unsplashCredits: (urls: Iterable<string>) => Promise<UnsplashCredits>;
  /** The active own domain of a handle; `grsites.de/<handle>` then sends visitors there. */
  customHostnameFor?: (handle: string) => string | null;
  /** The current draft behind a preview token (`services/sites/sitePreview.ts`). */
  loadPreview?: (token: string) => Promise<SitePreview | null>;
  /** Origins allowed to frame the preview: the Grünerator's own web and desktop apps. */
  previewFrameAncestors?: readonly string[];
  /** The Chatbots of Websites (`services/sites/chatbot/publicChatbot.ts`); absent: none. */
  chatbot?: {
    /** What a page of `handle` shows of its Chatbot; null while it does not answer. */
    view: (handle: string) => Promise<SiteChatView | null>;
    /** Answers a question posted to `<Website>/chat` as an event stream. */
    answer: (req: Request, res: Response, handle: string, siteTitle: string) => Promise<void>;
    /** What `/bot/<slug>` shows (view with a fresh token, canonical slug, who may embed it). */
    bySlug: (slug: string) => Promise<{
      view: SiteChatView;
      slug: string;
      embedOrigins: readonly string[];
    } | null>;
    /** Answers a question posted to `/bot/<slug>` as an event stream. */
    answerBot: (req: Request, res: Response, slug: string) => Promise<void>;
    /** Counts a thumb posted to `<Website>/chat/vote`; never a question. */
    vote: (req: Request, res: Response, handle: string) => Promise<void>;
    /** Counts a thumb posted to `/bot/<slug>/vote`. */
    voteBot: (req: Request, res: Response, slug: string) => Promise<void>;
  };
}

/** Set by the host gate on an own domain: the origin to render with (`https://www.anna.de`). */
export const CUSTOM_ORIGIN_LOCAL = 'customSiteOrigin';

/** The Website's own e-mail (contact block, else the legal notice) as the Chatbot's contact link. */
export function siteContactHref(
  snapshot: Pick<PublishedSiteSnapshot, 'contact_email' | 'legal'>
): string | null {
  return (
    normalizeChatbotContact(snapshot.contact_email) ?? normalizeChatbotContact(snapshot.legal.email)
  );
}

export function sendSiteNotFound(res: Response): void {
  res
    .status(404)
    .set({
      'Cache-Control': 'no-store',
      'Content-Security-Policy': SITE_BARE_CSP,
      'Content-Type': 'text/html; charset=utf-8',
    })
    .send(NOT_FOUND_HTML);
}

export function createSitePagesRouter(options: SitePagesOptions): Router {
  const {
    assets,
    origin,
    reportEmail,
    robots,
    loadSnapshot,
    blog,
    formatArticles,
    languages,
    unsplashCredits,
    customHostnameFor,
    loadPreview,
    previewFrameAncestors = [],
    chatbot,
  } = options;
  const router = Router();
  // Fonts and stock images read from disk; a page pulls several of them, so the cap sits above the page limit.
  const fileLimiter = createSitesReadLimiter(10_000);
  // Sitemap and feed read every article of a site; the host gate's limit sits upstream, this one at the route.
  const xmlLimiter = createSitesReadLimiter(2000);

  /** A link page's articles; relative to the Website, or absolute to the source on `origin`. */
  async function articlesOf(
    snapshot: PublishedSiteSnapshot,
    handle: string,
    atRoot: boolean
  ): Promise<SiteFormatArticles | null> {
    const { format } = snapshot.sections;
    return format ? ((await formatArticles?.({ handle, atRoot, origin }, format)) ?? null) : null;
  }

  router.use((_req, res, next) => {
    res.set('Content-Security-Policy', SITE_BARE_CSP);
    next();
  });

  router.get('/robots.txt', (_req, res) => {
    res.set('Content-Type', 'text/plain; charset=utf-8').send('User-agent: *\nAllow: /\n');
  });

  // German sites link the sunflower; Austrian ones have no icon, so the browser's
  // automatic /favicon.ico request gets an empty answer instead of a 404 (#6187).
  router.get(SITE_FAVICON_PATH, (_req, res) => {
    res
      .set({ 'Cache-Control': 'public, max-age=604800', 'Content-Type': 'image/svg+xml' })
      .send(SITE_FAVICON_SVG);
  });

  router.get('/favicon.ico', (_req, res) => {
    res.set('Cache-Control', 'public, max-age=604800').status(204).end();
  });

  if (loadPreview) {
    // Drafts are never public: no cache, no index, and framed only by the Grünerator.
    const previewLimiter = createSitesReadLimiter(2000);
    router.get(`${SITE_PREVIEW_PATH}/:token`, previewLimiter, async (req, res) => {
      const preview = await loadPreview(req.params.token as string);
      if (!preview) {
        sendSiteNotFound(res);
        return;
      }
      const home = preview.snapshot.sections.pages[0];
      const postsBlock = home?.blocks.find((block) => block.type === 'posts');
      const [hasBlog, latest, articles] = await Promise.all([
        blog.hasPublicPosts(preview.handle),
        postsBlock
          ? blog.publicPosts(preview.handle, {
              limit: postsBlock.count ?? 3,
              ...(postsBlock.category
                ? { term: { kind: 'category' as const, slug: postsBlock.category } }
                : {}),
            })
          : null,
        articlesOf(preview.snapshot, preview.handle, false),
      ]);
      const { html } = renderSitePage({
        document: 'home',
        snapshot: preview.snapshot,
        handle: preview.handle,
        origin,
        stylesheetHref: assets.stylesheet.href,
        fontUrl: siteFontUrl,
        consentScriptSrc: assets.consent.href,
        shareScriptSrc: assets.share.href,
        ...(articles ? { articles } : {}),
        reportEmail,
        robots: 'noindex',
        hasBlog,
        ...(latest ? { latestPosts: latest.posts } : {}),
      });
      // helmet's X-Frame-Options would forbid every frame; the CSP below names who may.
      res.removeHeader('X-Frame-Options');
      res
        .status(200)
        .set({
          'Cache-Control': 'private, no-store',
          'Content-Security-Policy': siteCsp(
            assets.styleHash(
              preview.snapshot.locale,
              null,
              formatUsesRaleway(preview.snapshot.sections.format, preview.snapshot.locale)
            ),
            previewFrameAncestors
          ),
          'Content-Type': 'text/html; charset=utf-8',
          'Referrer-Policy': 'no-referrer',
        })
        .send(html);
    });
  }

  router.get('/_site/fonts/:file', fileLimiter, (req, res) => {
    const path = assets.fontPath(req.params.file as string);
    if (!path) {
      sendSiteNotFound(res);
      return;
    }
    res.set('Cache-Control', 'public, max-age=604800');
    res.sendFile(path, { cacheControl: false }, (err) => {
      if (err && !res.headersSent) sendSiteNotFound(res);
    });
  });

  // The Chatbot app's build: content-hashed names, so every file is immutable.
  router.get(`${BOT_APP_PREFIX}:file`, fileLimiter, (req, res) => {
    const path = assets.botApp?.filePath(req.params.file as string);
    if (!path) {
      sendSiteNotFound(res);
      return;
    }
    res.set('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(path, { cacheControl: false }, (err) => {
      if (err && !res.headersSent) sendSiteNotFound(res);
    });
  });

  router.get('/_site/:asset', (req, res) => {
    const match = ASSET_PATTERN.exec(req.params.asset);
    if (!match) {
      sendSiteNotFound(res);
      return;
    }
    const asset = match[1] ? assets.stylesheet : assets[match[3] as 'consent' | 'chat' | 'share'];
    const version = match[2] ?? match[4];
    res
      .set({
        'Cache-Control':
          version === asset.version ? 'public, max-age=31536000, immutable' : 'public, max-age=60',
        'Content-Type': asset.contentType,
      })
      .send(asset.body);
  });

  router.get(
    '/api/image-picker/stock-image/:filename',
    fileLimiter,
    stockImageHandler({ allowLive: false })
  );

  interface OpenSite {
    handle: string;
    snapshot: PublishedSiteSnapshot;
    atRoot: boolean;
    /** The origin links and the canonical render with: an own domain's, or the Sites host. */
    renderOrigin: string;
    paths: SitePaths;
  }

  /**
   * The published Website a request names, or null once answered: a non-canonical handle and
   * a Website with an own domain are redirected (to `pathOf`, query kept), an unknown one is a 404.
   */
  async function openSite(
    req: Request,
    res: Response,
    pathOf: (paths: SitePaths) => string
  ): Promise<OpenSite | null> {
    const raw = req.params.handle as string;
    const checked = checkSiteHandle(raw);
    if (!checked.ok) {
      sendSiteNotFound(res);
      return null;
    }
    const { handle } = checked;
    const customOrigin: unknown = res.locals[CUSTOM_ORIGIN_LOCAL];
    const atRoot = typeof customOrigin === 'string';
    const queryAt = req.originalUrl.indexOf('?');
    const query = queryAt === -1 ? '' : req.originalUrl.slice(queryAt);
    if (handle !== raw) {
      res
        .set('Cache-Control', 'public, max-age=60')
        .redirect(301, `${pathOf(sitePaths(handle, atRoot))}${query}`);
      return null;
    }
    const ownHostname = atRoot ? null : (customHostnameFor?.(handle) ?? null);
    if (ownHostname) {
      // 302, not 301: a disconnected domain must not stay in visitors' caches forever.
      res
        .set('Cache-Control', 'public, max-age=300')
        .redirect(302, `https://${ownHostname}${pathOf(sitePaths(handle, true))}${query}`);
      return null;
    }
    const snapshot = await loadSnapshot(handle);
    if (!snapshot) {
      sendSiteNotFound(res);
      return null;
    }
    return {
      handle,
      snapshot,
      atRoot,
      renderOrigin: atRoot ? customOrigin : origin,
      paths: sitePaths(handle, atRoot),
    };
  }

  /** A body with an ETag, so a reload of an unchanged page costs a 304. */
  function sendCached(
    req: Request,
    res: Response,
    body: string,
    headers: Record<string, string>
  ): void {
    const etag = createHash('sha256').update(body).digest('base64url').slice(0, 27);
    res.set({
      'Cache-Control': 'public, max-age=60, must-revalidate',
      ETag: `"${etag}"`,
      ...headers,
    });
    if (req.fresh) {
      res.status(304).end();
      return;
    }
    res.status(200).send(body);
  }

  /** Credits for every Unsplash photo on the page; the privacy policy names Unsplash when used. */
  async function imagesOf(
    site: OpenSite,
    input: Pick<RenderSitePageInput, 'document' | 'blogView' | 'latestPosts' | 'articles'>
  ): Promise<Pick<RenderSitePageInput, 'imageCredits' | 'usesUnsplash'>> {
    const urls = collectUnsplashUrls([
      site.snapshot,
      input.latestPosts,
      input.articles?.posts,
      input.blogView,
    ]);
    if (input.document === 'datenschutz') {
      return {
        usesUnsplash: urls.size > 0 || (await blog.publicPostsUseUnsplash(site.handle)),
      };
    }
    return urls.size > 0 ? { imageCredits: await unsplashCredits(urls) } : {};
  }

  async function sendPage(
    req: Request,
    res: Response,
    site: OpenSite,
    input: Pick<
      RenderSitePageInput,
      | 'document'
      | 'pageId'
      | 'blogView'
      | 'hasBlog'
      | 'latestPosts'
      | 'languages'
      | 'language'
      | 'translationNotice'
      | 'easyText'
    >
  ): Promise<void> {
    const { format } = site.snapshot.sections;
    // Every page of a Website with an answering Chatbot carries its button; a business card none.
    const chat = format?.kind === 'card' ? null : ((await chatbot?.view(site.handle)) ?? null);
    // The privacy policy needs them too: a source's photos may be from Unsplash.
    const articles =
      input.document === 'home' || input.document === 'datenschutz'
        ? await articlesOf(site.snapshot, site.handle, site.atRoot)
        : null;
    const { html } = renderSitePage({
      ...input,
      ...(await imagesOf(site, { ...input, ...(articles ? { articles } : {}) })),
      ...(articles ? { articles } : {}),
      shareScriptSrc: assets.share.href,
      ...(chat ? { chat: { ...chat, scriptSrc: assets.chat.href } } : {}),
      snapshot: site.snapshot,
      handle: site.handle,
      origin: site.renderOrigin,
      atRoot: site.atRoot,
      stylesheetHref: assets.stylesheet.href,
      fontUrl: siteFontUrl,
      consentScriptSrc: assets.consent.href,
      reportEmail,
      robots,
    });
    const translated = siteLanguageSchema.safeParse(input.language);
    // The button and the chat page frame the chat from this Website's own origin.
    const frames = chat !== null && (chat.launcher || input.document === 'chat');
    sendCached(req, res, html, {
      'Content-Security-Policy': siteCsp(
        assets.styleHash(
          site.snapshot.locale,
          translated.success ? translated.data : null,
          // Raleway is on the home page of a form only, as `renderSitePage` draws it.
          input.document === 'home' && formatUsesRaleway(format, site.snapshot.locale)
        ),
        [],
        frames ? { chat: 'frame' } : {}
      ),
      'Content-Type': 'text/html; charset=utf-8',
    });
  }

  const page =
    (document: 'home' | 'page' | 'impressum' | 'datenschutz'): RequestHandler =>
    async (req, res) => {
      const slug = document === 'page' ? (req.params.slug as string) : null;
      const site = await openSite(req, res, (paths) =>
        document === 'page' ? paths.page(slug ?? '') : paths[document]
      );
      if (!site) return;
      const { pages } = site.snapshot.sections;
      // pages[0] is the home page; a further page is reached by its exact slug only.
      const found = slug === null ? null : pages.slice(1).find((p) => p.slug === slug);
      // A further page keeps its path; only a free one can name a language.
      const parsed = siteVersionLanguageSchema.safeParse(found ? null : slug);
      const wanted = parsed.success ? parsed.data : null;
      const versions =
        document === 'home' || wanted
          ? ((await languages?.(site.handle, site.snapshot, wanted)) ?? null)
          : null;
      if (slug !== null && !found && !(wanted && versions?.languages.includes(wanted))) {
        sendSiteNotFound(res);
        return;
      }
      if (wanted === SITE_EASY_LANGUAGE) {
        await sendPage(req, res, site, {
          document: 'easy',
          hasBlog: await blog.hasPublicPosts(site.handle),
          languages: versions?.languages ?? [],
          language: wanted,
          easyText: easyTextOf(versions?.easyText ?? ''),
        });
        return;
      }
      const isHome = document === 'home' || wanted !== null;
      const shown = isHome ? pages[0] : found;
      const postsBlock = shown?.blocks.find((block) => block.type === 'posts');
      const [hasBlog, latest] = await Promise.all([
        blog.hasPublicPosts(site.handle),
        postsBlock
          ? blog.publicPosts(site.handle, {
              limit: postsBlock.count ?? 3,
              ...(postsBlock.category
                ? { term: { kind: 'category' as const, slug: postsBlock.category } }
                : {}),
            })
          : null,
      ]);
      const shownSite = versions?.translations
        ? { ...site, snapshot: translateSnapshot(site.snapshot, versions.translations) }
        : site;
      await sendPage(req, res, shownSite, {
        document: isHome ? 'home' : document,
        ...(found ? { pageId: found.id } : {}),
        ...(versions ? { languages: versions.languages, translationNotice: versions.notice } : {}),
        ...(wanted ? { language: wanted } : {}),
        hasBlog,
        ...(latest ? { latestPosts: latest.posts } : {}),
      });
    };

  /**
   * `<Website>/chat`, the Chatbot's own page. A Website that already has a page with the path
   * `chat` keeps it: that page was there first.
   */
  const chatPage: RequestHandler = async (req, res, next) => {
    const site = await openSite(req, res, (paths) => paths.chat);
    if (!site) return;
    if (site.snapshot.sections.pages.slice(1).some((p) => p.slug === CHAT_SLUG)) {
      req.params.slug = CHAT_SLUG;
      await page('page')(req, res, next);
      return;
    }
    const isCard = site.snapshot.sections.format?.kind === 'card';
    const view = isCard ? null : await chatbot?.view(site.handle);
    if (!view) {
      sendSiteNotFound(res);
      return;
    }
    if (req.query.embed === '1') {
      // The chat alone, for the frames of this Website's own pages (button and chat page).
      if (!assets.botApp) {
        sendChatUnavailable(res);
        return;
      }
      const { html } = renderBotPage({
        document: 'chat',
        chat: {
          ...view,
          // Without a contact link of its own, the Chatbot of a Website offers the Website's e-mail.
          contact: view.contact || siteContactHref(site.snapshot),
          // Without a colour of its own, it takes the Website's.
          accent: view.accent ?? SITE_CHATBOT_LOCALE_ACCENT[site.snapshot.locale],
        },
        theme: themeOf(req),
        chatPath: site.paths.chat,
        datenschutzPath: site.paths.datenschutz,
        origin: site.renderOrigin,
        stylesheetHref: assets.stylesheet.href,
        fontUrl: siteFontUrl,
        app: assets.botApp,
        robots: 'noindex',
      });
      res
        .status(200)
        .set({
          // Carries a page token that is good for 24 h: no cache may keep it longer than 5 min.
          'Cache-Control': 'private, max-age=300',
          'Content-Security-Policy': siteCsp(assets.styleHash('de-DE'), ["'self'"], {
            chat: 'app',
          }),
          'Content-Type': 'text/html; charset=utf-8',
        })
        .send(html);
      return;
    }
    await sendPage(req, res, site, {
      document: 'chat',
      hasBlog: await blog.hasPublicPosts(site.handle),
    });
  };

  const chatJson = json({ limit: '16kb' });

  function sendChatUnavailable(res: Response): void {
    res
      .status(503)
      .set({
        'Cache-Control': 'no-store',
        'Content-Security-Policy': SITE_BARE_CSP,
        'Content-Type': 'text/html; charset=utf-8',
      })
      .send(UNAVAILABLE_HTML);
  }

  /** `/bot/<slug>` and its privacy policy: a Chatbot's own page, made to sit in an iframe. */
  const botPage =
    (document: 'chat' | 'datenschutz'): RequestHandler =>
    async (req, res) => {
      const slug = req.params.slug as string;
      if (!chatbot || !BOT_SLUG.test(slug)) {
        sendSiteNotFound(res);
        return;
      }
      let found: Awaited<ReturnType<typeof chatbot.bySlug>>;
      try {
        found = await chatbot.bySlug(slug);
      } catch (err) {
        log.warn(`[sitePages] chatbot lookup for ${slug} failed`, err);
        sendChatUnavailable(res);
        return;
      }
      if (!found) {
        sendSiteNotFound(res);
        return;
      }
      if (found.slug !== slug) {
        const queryAt = req.originalUrl.indexOf('?');
        const query = queryAt === -1 ? '' : req.originalUrl.slice(queryAt);
        const path = `/bot/${found.slug}${document === 'datenschutz' ? '/datenschutz' : ''}`;
        res.set('Cache-Control', 'public, max-age=60').redirect(301, `${path}${query}`);
        return;
      }
      const app = assets.botApp;
      if (document === 'chat' && !app) {
        sendChatUnavailable(res);
        return;
      }
      const { html } = renderBotPage({
        document,
        chat: found.view,
        chatPath: `/bot/${found.slug}`,
        origin,
        stylesheetHref: assets.stylesheet.href,
        fontUrl: siteFontUrl,
        app,
        robots,
        theme: themeOf(req),
      });
      // helmet's X-Frame-Options would forbid every frame; frame-ancestors names who may.
      res.removeHeader('X-Frame-Options');
      res
        .status(200)
        .set({
          // The page carries a token that is good for 24 h: no cache may keep it longer than 5 min.
          'Cache-Control': 'private, max-age=300',
          'Content-Security-Policy': siteCsp(
            assets.styleHash('de-DE'),
            found.embedOrigins.filter((o) => EMBED_ORIGIN.test(o)),
            document === 'chat' ? { chat: 'app' } : {}
          ),
          'Content-Type': 'text/html; charset=utf-8',
        })
        .send(html);
    };

  /**
   * `/bot/<slug>/embed.js`: the floating button for another page (`botEmbedScript`). The script
   * runs only on the listed domains; the frame it opens is refused anywhere else by frame-ancestors.
   */
  const botEmbed: RequestHandler = async (req, res) => {
    const slug = req.params.slug as string;
    const sendScript = (status: number, body: string, cache: string) =>
      res
        .status(status)
        .set({
          'Cache-Control': cache,
          // helmet's same-origin policy would keep every other page from loading the script.
          'Cross-Origin-Resource-Policy': 'cross-origin',
          'Content-Type': 'text/javascript; charset=utf-8',
        })
        .send(body);
    const missing = '/* Diesen Chatbot gibt es nicht, oder er antwortet gerade nicht. */\n';
    if (!chatbot || !BOT_SLUG.test(slug)) {
      sendScript(404, missing, 'no-store');
      return;
    }
    let found: Awaited<ReturnType<typeof chatbot.bySlug>>;
    try {
      found = await chatbot.bySlug(slug);
    } catch (err) {
      log.warn(`[sitePages] chatbot embed lookup for ${slug} failed`, err);
      sendScript(503, missing, 'no-store');
      return;
    }
    if (!found) {
      sendScript(404, missing, 'public, max-age=60');
      return;
    }
    const { view } = found;
    sendScript(
      200,
      botEmbedScript({
        name: view.name,
        greeting: view.greeting,
        chatUrl: `${origin}/bot/${found.slug}`,
        origins: found.embedOrigins.filter((o) => EMBED_ORIGIN.test(o)),
        accent: view.accent ?? null,
        launcherLabel: view.launcherLabel ?? '',
        launcherSide: view.launcherSide ?? 'right',
        bubble: view.bubble ?? false,
        theme: themeOf(req),
        open: req.query.open === '1',
      }),
      // No token inside: the frame fetches its own. Settings show up within five minutes.
      'public, max-age=300'
    );
  };

  const askBot: RequestHandler = async (req, res) => {
    const refuse = (status: number, error: string) =>
      res.status(status).set('Cache-Control', 'no-store').json({ error });
    const slug = req.params.slug as string;
    // Same rule as `<Website>/chat`: the iframe is on this host, so its question is same-origin.
    const from = req.get('sec-fetch-site');
    if (!chatbot || !BOT_SLUG.test(slug) || (from !== undefined && from !== 'same-origin')) {
      refuse(404, SITE_CHATBOT_MESSAGES.unavailable);
      return;
    }
    await new Promise<void>((resolve) => {
      chatJson(req, res, (err?: unknown) => {
        if (err) refuse(400, SITE_CHATBOT_MESSAGES.invalid);
        resolve();
      });
    });
    if (res.headersSent) return;
    try {
      await chatbot.answerBot(req, res, slug);
    } catch (err) {
      log.warn(`[sitePages] chatbot question for ${slug} failed`, err);
      if (!res.headersSent) refuse(503, SITE_CHATBOT_MESSAGES.unavailable);
      else res.end();
    }
  };

  const askChatbot: RequestHandler = async (req, res) => {
    const refuse = (status: number, error: string) =>
      res.status(status).set('Cache-Control', 'no-store').json({ error });
    // Only the Website's own pages ask; a browser on another site says so in Sec-Fetch-Site.
    const from = req.get('sec-fetch-site');
    if (!chatbot || (from !== undefined && from !== 'same-origin')) {
      refuse(404, SITE_CHATBOT_MESSAGES.unavailable);
      return;
    }
    const checked = checkSiteHandle(req.params.handle as string);
    const snapshot =
      checked.ok && checked.handle === req.params.handle
        ? await loadSnapshot(checked.handle)
        : null;
    if (!checked.ok || !snapshot) {
      refuse(404, SITE_CHATBOT_MESSAGES.unavailable);
      return;
    }
    await new Promise<void>((resolve) => {
      chatJson(req, res, (err?: unknown) => {
        if (err) refuse(400, SITE_CHATBOT_MESSAGES.invalid);
        resolve();
      });
    });
    if (res.headersSent) return;
    await chatbot.answer(req, res, checked.handle, snapshot.site_title);
  };

  const voteBot: RequestHandler = async (req, res) => {
    const refuse = (status: number, error: string) =>
      res.status(status).set('Cache-Control', 'no-store').json({ error });
    const slug = req.params.slug as string;
    const from = req.get('sec-fetch-site');
    if (!chatbot || !BOT_SLUG.test(slug) || (from !== undefined && from !== 'same-origin')) {
      refuse(404, SITE_CHATBOT_MESSAGES.unavailable);
      return;
    }
    await new Promise<void>((resolve) => {
      chatJson(req, res, (err?: unknown) => {
        if (err) refuse(400, SITE_CHATBOT_MESSAGES.invalid);
        resolve();
      });
    });
    if (res.headersSent) return;
    try {
      await chatbot.voteBot(req, res, slug);
    } catch (err) {
      log.warn(`[sitePages] chatbot vote for ${slug} failed`, err);
      if (!res.headersSent) refuse(503, SITE_CHATBOT_MESSAGES.unavailable);
      else res.end();
    }
  };

  const voteChatbot: RequestHandler = async (req, res) => {
    const refuse = (status: number, error: string) =>
      res.status(status).set('Cache-Control', 'no-store').json({ error });
    const from = req.get('sec-fetch-site');
    if (!chatbot || (from !== undefined && from !== 'same-origin')) {
      refuse(404, SITE_CHATBOT_MESSAGES.unavailable);
      return;
    }
    const checked = checkSiteHandle(req.params.handle as string);
    if (!checked.ok || checked.handle !== req.params.handle) {
      refuse(404, SITE_CHATBOT_MESSAGES.unavailable);
      return;
    }
    await new Promise<void>((resolve) => {
      chatJson(req, res, (err?: unknown) => {
        if (err) refuse(400, SITE_CHATBOT_MESSAGES.invalid);
        resolve();
      });
    });
    if (res.headersSent) return;
    try {
      await chatbot.vote(req, res, checked.handle);
    } catch (err) {
      log.warn(`[sitePages] chatbot vote for ${checked.handle} failed`, err);
      if (!res.headersSent) refuse(503, SITE_CHATBOT_MESSAGES.unavailable);
      else res.end();
    }
  };

  /** `?seite=n`: absent is page 1; anything but a plain number from 2 up is not a page. */
  const pageNumber = (raw: unknown): number | null => {
    if (raw === undefined) return 1;
    return typeof raw === 'string' && /^[1-9]\d{0,3}$/.test(raw) && raw !== '1'
      ? Number(raw)
      : null;
  };

  const blogIndex =
    (kind: SiteTermKind | null): RequestHandler =>
    async (req, res) => {
      const termSlug = kind ? (req.params.term as string) : null;
      const site = await openSite(req, res, ({ blogPaths }) =>
        kind && termSlug ? blogPaths.term(kind, termSlug) : blogPaths.index
      );
      if (!site) return;
      const current = pageNumber(req.query.seite);
      const term = kind && termSlug ? await blog.publicTerm(site.handle, kind, termSlug) : null;
      if (current === null || (kind && !term)) {
        sendSiteNotFound(res);
        return;
      }
      const { posts, total } = await blog.publicPosts(site.handle, {
        limit: SITE_BLOG_PAGE_SIZE,
        offset: (current - 1) * SITE_BLOG_PAGE_SIZE,
        ...(kind && term ? { term: { kind, slug: term.slug } } : {}),
      });
      if (posts.length === 0) {
        sendSiteNotFound(res);
        return;
      }
      await sendPage(req, res, site, {
        document: 'blog',
        hasBlog: true,
        blogView: {
          kind: 'index',
          index: {
            posts,
            page: current,
            pageCount: Math.ceil(total / SITE_BLOG_PAGE_SIZE),
            term: kind && term ? { ...term, kind } : null,
          },
        },
      });
    };

  const article: RequestHandler = async (req, res) => {
    const slug = req.params.post as string;
    const site = await openSite(req, res, ({ blogPaths }) => blogPaths.post(slug));
    if (!site) return;
    const found = await blog.publicArticle(site.handle, slug);
    if (!found) {
      sendSiteNotFound(res);
      return;
    }
    await sendPage(req, res, site, {
      document: 'blog',
      hasBlog: true,
      blogView: { kind: 'article', article: found },
    });
  };

  const feed: RequestHandler = async (req, res) => {
    const site = await openSite(req, res, ({ blogPaths }) => blogPaths.feed);
    if (!site) return;
    const { posts } = await blog.publicPosts(site.handle, { limit: SITE_BLOG_FEED_SIZE });
    if (posts.length === 0) {
      sendSiteNotFound(res);
      return;
    }
    const at = (path: string) => `${site.renderOrigin}${path}`;
    const xml = renderBlogFeed({
      title: `${site.snapshot.site_title} – Blog`,
      link: at(site.paths.blogPaths.index),
      self: at(site.paths.blogPaths.feed),
      locale: site.snapshot.locale,
      origin: site.renderOrigin,
      posts,
      postUrl: (postSlug) => at(site.paths.blogPaths.post(postSlug)),
    });
    sendCached(req, res, xml, { 'Content-Type': 'application/rss+xml; charset=utf-8' });
  };

  const sitemap: RequestHandler = async (req, res) => {
    const site = await openSite(req, res, (paths) => paths.sitemap);
    if (!site) return;
    const { paths } = site;
    const at = (path: string) => `${site.renderOrigin}${path}`;
    const [index, versions] = await Promise.all([
      blog.publicBlogIndex(site.handle),
      languages?.(site.handle, site.snapshot, null),
    ]);
    const [, ...further] = site.snapshot.sections.pages;
    const xml = renderSitemap([
      { loc: at(paths.home) },
      ...(versions?.languages ?? []).map((language) => ({ loc: at(paths.version(language)) })),
      ...further.map((p) => ({ loc: at(paths.page(p.slug)) })),
      ...(index.posts.length > 0
        ? [
            { loc: at(paths.blogPaths.index), lastmod: index.posts[0]!.updatedAt },
            ...index.posts.map((p) => ({
              loc: at(paths.blogPaths.post(p.slug)),
              lastmod: p.updatedAt,
            })),
            ...index.terms.map((t) => ({ loc: at(paths.blogPaths.term(t.kind, t.slug)) })),
          ]
        : []),
    ]);
    sendCached(req, res, xml, { 'Content-Type': 'application/xml; charset=utf-8' });
  };

  const contactFile: RequestHandler = async (req, res) => {
    const site = await openSite(req, res, (paths) => paths.vcard);
    if (!site) return;
    if (site.snapshot.sections.format?.kind !== 'card') {
      sendSiteNotFound(res);
      return;
    }
    sendCached(req, res, buildVcard(site.snapshot, `${site.renderOrigin}${site.paths.home}`), {
      'Content-Type': 'text/vcard; charset=utf-8',
    });
  };

  // `bot` is a reserved handle, so these never shadow a Website.
  router.get('/bot/:slug', botPage('chat'));
  router.get('/bot/:slug/datenschutz', botPage('datenschutz'));
  router.get('/bot/:slug/embed.js', fileLimiter, botEmbed);
  router.post('/bot/:slug', askBot);
  router.post('/bot/:slug/vote', voteBot);

  router.get('/:handle', page('home'));
  router.get('/:handle/impressum', page('impressum'));
  router.get('/:handle/datenschutz', page('datenschutz'));
  router.get('/:handle/kontakt.vcf', contactFile);
  router.get('/:handle/sitemap.xml', xmlLimiter, sitemap);
  router.get('/:handle/blog', blogIndex(null));
  router.get('/:handle/blog/feed.xml', xmlLimiter, feed);
  router.get('/:handle/blog/kategorie/:term', blogIndex('category'));
  router.get('/:handle/blog/schlagwort/:term', blogIndex('tag'));
  router.get('/:handle/blog/:post', article);
  router.get(`/:handle/${CHAT_SLUG}`, chatPage);
  router.post(`/:handle/${CHAT_SLUG}`, askChatbot);
  router.post(`/:handle/${CHAT_SLUG}/vote`, voteChatbot);
  router.get('/:handle/:slug', page('page'));

  router.use((_req, res) => sendSiteNotFound(res));

  const onError: ErrorRequestHandler = (err: unknown, req, res, _next) => {
    if (res.headersSent) {
      res.destroy();
      return;
    }
    // The router rejects a malformed percent-encoding in a path parameter before any handler runs.
    if (err instanceof URIError && (err as URIError & { status?: unknown }).status === 400) {
      sendSiteNotFound(res);
      return;
    }
    log.error(`site page ${req.path} failed:`, err);
    res
      .status(500)
      .set({
        'Cache-Control': 'no-store',
        'Content-Security-Policy': SITE_BARE_CSP,
        'Content-Type': 'text/plain; charset=utf-8',
      })
      .send('Die Website ist gerade nicht erreichbar.');
  };
  router.use(onError);

  return router;
}
