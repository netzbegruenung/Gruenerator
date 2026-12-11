import { createHash } from 'node:crypto';

import { checkSiteHandle, type PublishedSiteSnapshot } from '@gruenerator/contracts';
import {
  renderSitePage,
  SITE_FAVICON_PATH,
  SITE_FAVICON_SVG,
  sitePaths,
  type RenderSitePageInput,
} from '@gruenerator/sites-design/server';
import { type ErrorRequestHandler, type RequestHandler, type Response, Router } from 'express';

import { createLogger } from '../../../utils/logger.js';
import { stockImageHandler } from '../../image/stockImage.js';

import { siteFontUrl, type SiteAssets } from './siteAssets.js';
import { createSitesReadLimiter, SITE_BARE_CSP, siteCsp } from './siteSecurity.js';

const log = createLogger('sitePages');

const ASSET_PATTERN = /^(site)\.([0-9a-f]{12})\.css$|^(consent)\.([0-9a-f]{12})\.js$/;
const NOT_FOUND_HTML =
  '<!DOCTYPE html><html lang="de"><meta charset="utf-8"><title>Nicht gefunden</title><p>Diese Website gibt es nicht.</p></html>';

type SiteDocument = RenderSitePageInput['document'];

export interface SitePagesOptions {
  assets: SiteAssets;
  origin: string;
  reportEmail: string;
  robots: 'index' | 'noindex';
  loadSnapshot: (handle: string) => Promise<PublishedSiteSnapshot | null>;
  /** The active own domain of a handle; `grsites.de/<handle>` then sends visitors there. */
  customHostnameFor?: (handle: string) => string | null;
}

/** Set by the host gate on an own domain: the origin to render with (`https://www.anna.de`). */
export const CUSTOM_ORIGIN_LOCAL = 'customSiteOrigin';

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
  const { assets, origin, reportEmail, robots, loadSnapshot, customHostnameFor } = options;
  const router = Router();
  // Fonts and stock images read from disk; a page pulls several of them, so the cap sits above the page limit.
  const fileLimiter = createSitesReadLimiter(10_000);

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

  router.get('/_site/:asset', (req, res) => {
    const match = ASSET_PATTERN.exec(req.params.asset);
    if (!match) {
      sendSiteNotFound(res);
      return;
    }
    const asset = match[1] ? assets.stylesheet : assets.consent;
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

  const page =
    (document: SiteDocument): RequestHandler =>
    async (req, res) => {
      const slug = document === 'page' ? (req.params.slug as string) : null;
      const raw = req.params.handle as string;
      const checked = checkSiteHandle(raw);
      if (!checked.ok) {
        sendSiteNotFound(res);
        return;
      }
      const { handle } = checked;
      const customOrigin: unknown = res.locals[CUSTOM_ORIGIN_LOCAL];
      const atRoot = typeof customOrigin === 'string';
      const pathOf = (atHostRoot: boolean) => {
        const paths = sitePaths(handle, atHostRoot);
        return document === 'page' ? paths.page(slug ?? '') : paths[document];
      };
      if (handle !== raw) {
        res.set('Cache-Control', 'public, max-age=60').redirect(301, pathOf(atRoot));
        return;
      }
      const ownHostname = atRoot ? null : (customHostnameFor?.(handle) ?? null);
      if (ownHostname) {
        // 302, not 301: a disconnected domain must not stay in visitors' caches forever.
        res
          .set('Cache-Control', 'public, max-age=300')
          .redirect(302, `https://${ownHostname}${pathOf(true)}`);
        return;
      }
      const snapshot = await loadSnapshot(handle);
      if (!snapshot) {
        sendSiteNotFound(res);
        return;
      }
      // pages[0] is the home page; a further page is reached by its exact slug only.
      const found =
        slug === null ? null : snapshot.sections.pages.slice(1).find((p) => p.slug === slug);
      if (slug !== null && !found) {
        sendSiteNotFound(res);
        return;
      }
      const { html } = renderSitePage({
        snapshot,
        handle,
        document,
        ...(found ? { pageId: found.id } : {}),
        origin: atRoot ? customOrigin : origin,
        atRoot,
        stylesheetHref: assets.stylesheet.href,
        fontUrl: siteFontUrl,
        consentScriptSrc: assets.consent.href,
        reportEmail,
        robots,
      });
      const etag = createHash('sha256').update(html).digest('base64url').slice(0, 27);
      res.set({
        'Content-Security-Policy': siteCsp(assets.styleHash(snapshot.locale)),
        'Cache-Control': 'public, max-age=60, must-revalidate',
        ETag: `"${etag}"`,
      });
      if (req.fresh) {
        res.status(304).end();
        return;
      }
      res.status(200).set('Content-Type', 'text/html; charset=utf-8').send(html);
    };

  router.get('/:handle', page('home'));
  router.get('/:handle/impressum', page('impressum'));
  router.get('/:handle/datenschutz', page('datenschutz'));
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
