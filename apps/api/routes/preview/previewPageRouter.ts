/**
 * GET /api/preview/page/<share page path>
 *
 * Serves the web app's index.html for a share page with the shared item's
 * title, description and image in its meta tags, so a link pasted into
 * WhatsApp, Signal or Mastodon shows what was shared instead of the generic
 * card. The deployment's nginx sends EVERY request for a share page here, not
 * only known crawlers: a user-agent list goes stale with each new messenger,
 * and search engines must see what people see.
 *
 * The shell comes from the web container, which has already written the
 * requesting host and path into canonical and og:url. Its response headers
 * replace the API's own: this response is a web page, not an API answer, and
 * the API's CSP would stop the app from booting. Any failure answers 502, on
 * which nginx serves the unmodified shell itself — a share page must never be
 * down because its preview is.
 */
import http from 'node:http';

import { Router, type Request, type Response } from 'express';

import { env } from '../../config/env.js';
import { applyLinkPreview } from '../../services/linkPreview/previewTags.js';
import { matchSharePage } from '../../services/linkPreview/resolvers.js';
import { createLogger } from '../../utils/logger.js';

const log = createLogger('linkPreview');

const SHELL_TIMEOUT_MS = 3000;

/** Set by the API's helmet; a web page gets the web container's values or none. */
const API_ONLY_HEADERS = [
  'content-security-policy',
  'cross-origin-opener-policy',
  'cross-origin-resource-policy',
  'cross-origin-embedder-policy',
  'origin-agent-cluster',
  'x-frame-options',
  'referrer-policy',
  'permissions-policy',
];
const SHELL_HEADERS = [
  'content-security-policy',
  'x-frame-options',
  'referrer-policy',
  'permissions-policy',
  'x-content-type-options',
  'cache-control',
];

interface Shell {
  html: string;
  headers: http.IncomingHttpHeaders;
}

export type FetchShell = (pagePath: string, host: string) => Promise<Shell>;

const fetchShellFromWeb: FetchShell = (pagePath, host) =>
  new Promise((resolve, reject) => {
    if (!env.WEB_INTERNAL_URL) {
      reject(new Error('WEB_INTERNAL_URL is not set'));
      return;
    }
    // The address comes from the environment alone; the request only names the
    // path, which matchSharePage has already checked.
    const web = new URL(env.WEB_INTERNAL_URL);
    const request = http.get(
      {
        hostname: web.hostname,
        port: web.port || 80,
        path: pagePath,
        // identity: the shell is rewritten as text below.
        headers: { host, 'accept-encoding': 'identity' },
        timeout: SHELL_TIMEOUT_MS,
      },
      (upstream) => {
        if (upstream.statusCode !== 200) {
          upstream.resume();
          reject(new Error(`web answered ${upstream.statusCode}`));
          return;
        }
        const chunks: Buffer[] = [];
        upstream.on('data', (chunk: Buffer) => chunks.push(chunk));
        upstream.on('end', () =>
          resolve({ html: Buffer.concat(chunks).toString('utf8'), headers: upstream.headers })
        );
        upstream.on('error', reject);
      }
    );
    request.on('timeout', () => request.destroy(new Error('web timed out')));
    request.on('error', reject);
  });

function absoluteImage(image: string | null, origin: string): string | null {
  if (!image) return null;
  return image.startsWith('/') ? `${origin}${image}` : image;
}

export function createPreviewPageRouter(fetchShell: FetchShell = fetchShellFromWeb): Router {
  const router = Router();

  router.get('/*pagePath', async (req: Request, res: Response) => {
    const pagePath = req.path;
    const lookup = matchSharePage(pagePath);
    if (!lookup) {
      res.status(404).json({ error: 'Not a share page' });
      return;
    }

    const host = req.headers.host ?? '';
    let shell: Shell;
    try {
      shell = await fetchShell(pagePath, host);
    } catch (error) {
      log.warn(`shell for ${pagePath} unavailable: ${(error as Error).message}`);
      res.status(502).json({ error: 'Shell unavailable' });
      return;
    }

    let html = shell.html;
    try {
      const preview = await lookup(req);
      if (preview) {
        html = applyLinkPreview(html, {
          title: preview.title,
          description: preview.description,
          imageUrl: absoluteImage(preview.image, env.WEB_BASE_URL || `https://${host}`),
        });
      }
    } catch (error) {
      // The page still works with the generic card.
      log.error(`preview for ${pagePath} failed: ${(error as Error).message}`);
    }

    for (const name of API_ONLY_HEADERS) res.removeHeader(name);
    for (const name of SHELL_HEADERS) {
      const value = shell.headers[name];
      if (value !== undefined) res.setHeader(name, value);
    }
    // Share links stay out of search indexes, whatever the shell said.
    res.setHeader('X-Robots-Tag', 'noindex');
    res.status(200).type('html').send(html);
  });

  return router;
}
