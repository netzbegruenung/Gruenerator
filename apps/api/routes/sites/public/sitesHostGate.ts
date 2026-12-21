import compression from 'compression';
import {
  type ErrorRequestHandler,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
  Router,
} from 'express';

import { shouldCompress } from '../../../middleware/compressionFilter.js';
import { type CustomHost } from '../../../services/sites/customDomainHosts.js';
import { createLogger } from '../../../utils/logger.js';

import { CUSTOM_ORIGIN_LOCAL, sendSiteNotFound } from './sitePages.js';
import { createSitesReadLimiter, siteHelmet } from './siteSecurity.js';

const log = createLogger('sitesHostGate');

const PASSTHROUGH_PATH = /^\/api\/share\/[A-Za-z0-9_-]{6,128}\/preview$/;

export function isSitesPassthrough(method: string, path: string): boolean {
  return (method === 'GET' || method === 'HEAD') && PASSTHROUGH_PATH.test(path);
}

// `/<handle>`, `/<handle>/<page>`, under `/<handle>/blog` up to an archive (`kategorie/<slug>`),
// and a Chatbot's thumb address: `/<handle>/chat/vote` or `/bot/<slug>/vote`.
const PAGE_PATH =
  /^\/(?!_site(?:\/|$))[^/]+(?:\/blog(?:\/[^/]+){1,2}|\/chat\/vote|\/[^/]+)?\/?$|^\/bot\/[^/]+\/vote\/?$/;
const UNLIMITED_PATHS = new Set(['/robots.txt', '/favicon.ico']);

export function isSitesPagePath(path: string): boolean {
  return PAGE_PATH.test(path) && !UNLIMITED_PATHS.has(path);
}

// `chat/vote` is the Chatbot's thumb address (`<chat page>/vote`), the one page path with a second segment.
const CUSTOM_PAGE_PATH = /^\/(blog(?:\/[^/]+){1,2}|chat\/vote|[^/]+)?\/?$/;
const CUSTOM_PASSTHROUGH_PREFIXES = ['/_site/', '/api/image-picker/stock-image/'];
const CUSTOM_PASSTHROUGH_PATHS = new Set(['/robots.txt', '/favicon.ico']);

/**
 * On an own domain the Website sits at the root: `/impressum`, `/<slug>` or `/blog/…` is served
 * as `/<handle>/impressum`, `/<handle>/<slug>` or `/<handle>/blog/…` by the same page router,
 * which answers 404 for a path the Website has no page for. Assets pass unchanged; paths deeper
 * than the blog's archives are a 404. The handle is
 * always the domain's own — without that, `anna.de/bernd` would render Bernd's Website.
 */
export function customHostPath(path: string, handle: string): string | null {
  if (CUSTOM_PASSTHROUGH_PATHS.has(path)) return path;
  if (CUSTOM_PASSTHROUGH_PREFIXES.some((prefix) => path.startsWith(prefix))) return path;
  const page = CUSTOM_PAGE_PATH.exec(path);
  if (page) return `/${encodeURIComponent(handle)}${page[1] ? `/${page[1]}` : ''}`;
  return null;
}

export const sitesReadLimiter: RequestHandler = createSitesReadLimiter(2000);

export interface SitesHostGateOptions {
  host: string;
  origin: string;
  pages: Router;
  limiter: RequestHandler;
  robots: 'index' | 'noindex';
  /** Own domains of Websites (`customDomainHosts.ts`); without it only `host` is served. */
  lookupCustomHost?: (hostname: string) => CustomHost | null;
}

function sendSiteError(res: Response): void {
  if (res.headersSent) {
    res.destroy();
    return;
  }
  res
    .status(500)
    .set({ 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8' })
    .send('Die Website ist gerade nicht erreichbar.');
}

function requestHostname(req: Request): string {
  return typeof req.hostname === 'string' ? req.hostname.toLowerCase() : '';
}

export function createSitesUnavailableGate(host: string): RequestHandler {
  const wwwHost = `www.${host}`;
  return (req: Request, res: Response, next: NextFunction) => {
    const hostname = requestHostname(req);
    if (hostname !== host && hostname !== wwwHost) {
      next();
      return;
    }
    sendSiteNotFound(res);
  };
}

export function createSitesHostGate(options: SitesHostGateOptions): RequestHandler {
  const { host, origin, pages, limiter, robots, lookupCustomHost } = options;
  const wwwHost = `www.${host}`;

  const inner = Router();
  const pageLimiter: RequestHandler = (req, res, next) => {
    if (isSitesPagePath(req.path)) limiter(req, res, next);
    else next();
  };
  inner.use(siteHelmet, compression({ filter: shouldCompress, level: 6 }), pageLimiter, pages);
  inner.use((_req: Request, res: Response) => sendSiteNotFound(res));
  const onError: ErrorRequestHandler = (err: unknown, req, res, _next) => {
    log.error(`sites host ${req.path} failed:`, err);
    sendSiteError(res);
  };
  inner.use(onError);

  return (req: Request, res: Response, next: NextFunction) => {
    const hostname = requestHostname(req);
    if (hostname === wwwHost) {
      res.redirect(301, `${origin}${req.originalUrl}`);
      return;
    }
    const custom = hostname === host ? null : (lookupCustomHost?.(hostname) ?? null);
    if (hostname !== host && !custom) {
      next();
      return;
    }
    if (custom && hostname !== custom.hostname) {
      res.redirect(301, `https://${custom.hostname}${req.originalUrl}`);
      return;
    }
    if (robots === 'noindex') res.set('X-Robots-Tag', 'noindex, nofollow');
    if (isSitesPassthrough(req.method, req.path)) {
      next();
      return;
    }
    if (custom) {
      const path = customHostPath(req.path, custom.handle);
      if (path === null) {
        sendSiteNotFound(res);
        return;
      }
      const query = req.url.indexOf('?');
      req.url = query === -1 ? path : `${path}${req.url.slice(query)}`;
      res.locals[CUSTOM_ORIGIN_LOCAL] = `https://${custom.hostname}`;
    }
    inner(req, res, (err?: unknown) => {
      if (err) {
        log.error(`sites host ${req.path} failed:`, err);
        sendSiteError(res);
        return;
      }
      sendSiteNotFound(res);
    });
  };
}
