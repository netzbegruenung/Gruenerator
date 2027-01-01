import { readFileSync } from 'node:fs';
import { createServer, request, type IncomingHttpHeaders, type Server } from 'node:http';
import { type AddressInfo } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import express, { type RequestHandler, Router } from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('../../../config/env.js', () => ({ env: { THUMBNAIL_CACHE_DIR: '/nonexistent' } }));

const { createSitesHostGate, createSitesUnavailableGate, customHostPath, isSitesPassthrough } =
  await import('./sitesHostGate.js');
const { CUSTOM_ORIGIN_LOCAL } = await import('./sitePages.js');
const { siteOrigin } = await import('../../../config/sitesOrigin.js');
const { createSitesReadLimiter, SITE_BARE_CSP } = await import('./siteSecurity.js');

const apiRoot = join(dirname(fileURLToPath(import.meta.url)), '../../..');

interface Reply {
  status: number;
  headers: IncomingHttpHeaders;
  text: string;
}

let server: Server;
let port = 0;
let limited = 0;

const get = (
  path: string,
  host: string,
  init: { method?: string } = {},
  to: number = port
): Promise<Reply> =>
  new Promise((resolve, reject) => {
    const req = request(
      { host: '127.0.0.1', port: to, path, method: init.method ?? 'GET', headers: { host } },
      (res) => {
        let text = '';
        res.setEncoding('utf8');
        res.on('data', (chunk: string) => (text += chunk));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, text }));
      }
    );
    req.on('error', reject);
    req.end();
  });

const body = async (reply: Promise<Reply>) => (await reply).text;

beforeAll(async () => {
  const pages = Router();
  const withOrigin = (text: string, locals: Record<string, unknown>) => {
    const origin = locals[CUSTOM_ORIGIN_LOCAL];
    return typeof origin === 'string' ? `${text} @${origin}` : text;
  };
  pages.get('/anna', (req, res) => {
    res.send(withOrigin(req.query.x === '1' ? 'page x=1' : 'page', res.locals));
  });
  pages.get('/anna/impressum', (_req, res) => {
    res.send(withOrigin('impressum', res.locals));
  });
  pages.get('/anna/wahlprogramm', (_req, res) => {
    res.send(withOrigin('wahlprogramm', res.locals));
  });
  pages.get('/bernd', (_req, res) => {
    res.send('bernd');
  });
  pages.get('/_site/site.css', (_req, res) => {
    res.send('css');
  });
  pages.get('/_site/fonts/a.woff2', (_req, res) => {
    res.send('font');
  });
  pages.get('/api/image-picker/stock-image/a.jpg', (_req, res) => {
    res.send('img');
  });
  pages.get('/robots.txt', (_req, res) => {
    res.send('robots');
  });
  pages.get('/boom', () => {
    throw new Error('boom');
  });
  const limiter: RequestHandler = (_req, _res, next) => {
    limited += 1;
    next();
  };

  const app = express();
  app.set('trust proxy', 1);
  app.use(
    createSitesHostGate({
      host: 'sites.localhost',
      origin: 'https://sites.localhost',
      pages,
      limiter,
      robots: 'noindex',
      lookupCustomHost: (hostname) =>
        hostname === 'www.anna.de' || hostname === 'anna.de'
          ? { hostname: 'www.anna.de', handle: 'anna' }
          : null,
    })
  );
  app.get('/x', (_req, res) => {
    res.send('app');
  });
  app.get('/api/share/abcdef123/preview', (_req, res) => {
    res.send('preview');
  });
  app.get('/api/auth/get-session', (_req, res) => {
    res.cookie('session', 'secret').send('session');
  });
  app.get('/health', (_req, res) => {
    res.send('ok');
  });

  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = (server.address() as AddressInfo).port;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe('createSitesHostGate', () => {
  it('requests on other hosts reach the app unchanged', async () =>
    expect(await body(get('/x', 'app.localhost'))).toBe('app'));

  it('www redirects to the configured origin keeping path and query', async () => {
    const res = await get('/anna?x=1', 'www.sites.localhost');
    expect(res.status).toBe(301);
    expect(res.headers.location).toBe('https://sites.localhost/anna?x=1');
  });

  it('serves the site on the sites host, ignoring port and case', async () =>
    expect(await body(get('/anna', 'SITES.localhost:3001'))).toBe('page'));

  it("the app's own routes are 404 on the sites host", async () => {
    for (const p of [
      '/x',
      '/api/auth/get-session',
      '/health',
      '/api/sites',
      '/api/share/abcdef123/download',
    ])
      expect((await get(p, 'sites.localhost')).status).toBe(404);
  });

  it('only the media preview passes through, and only for reads', async () => {
    expect(await body(get('/api/share/abcdef123/preview', 'sites.localhost'))).toBe('preview');
    expect(
      (await get('/api/share/abcdef123/preview', 'sites.localhost', { method: 'POST' })).status
    ).toBe(404);
  });

  it('no sites-host response sets a cookie', async () => {
    for (const p of ['/anna', '/nope', '/api/auth/get-session'])
      expect((await get(p, 'sites.localhost')).headers['set-cookie']).toBeUndefined();
  });

  it('sites-host responses carry the site security headers and noindex', async () => {
    const res = await get('/nope', 'sites.localhost');
    expect(res.headers['x-robots-tag']).toBe('noindex, nofollow');
    expect(res.headers['cross-origin-resource-policy']).toBe('same-origin');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('the limiter runs for gated requests only', async () => {
    const before = limited;
    await get('/anna', 'sites.localhost');
    expect(limited).toBe(before + 1);
    await get('/x', 'app.localhost');
    expect(limited).toBe(before + 1);
    await get('/api/share/abcdef123/preview', 'sites.localhost');
    expect(limited).toBe(before + 1);
  });

  it('the limiter counts the page routes, subpages and unknown names, not assets', async () => {
    const before = limited;
    for (const p of [
      '/anna/impressum',
      '/anna/datenschutz',
      '/anna/themen',
      '/nope',
      '/anna/chat/vote',
      '/bot/frag-anna-aB12cD/vote',
    ])
      await get(p, 'sites.localhost');
    expect(limited).toBe(before + 6);
    for (const p of [
      '/_site/site.css',
      '/_site/fonts/a.woff2',
      '/api/image-picker/stock-image/a.jpg?w=800&fmt=webp',
      '/robots.txt',
      '/favicon.ico',
    ])
      await get(p, 'sites.localhost');
    expect(limited).toBe(before + 6);
  });

  it('a limited page answers 429 with no-store, the bare CSP and a German body', async () => {
    const app = express();
    app.use(
      createSitesHostGate({
        host: 'sites.localhost',
        origin: 'https://sites.localhost',
        pages: Router().get('/:handle', (_req, res) => {
          res.send('page');
        }),
        limiter: createSitesReadLimiter(1),
        robots: 'noindex',
      })
    );
    const limitedServer = createServer(app);
    await new Promise<void>((resolve) => limitedServer.listen(0, '127.0.0.1', resolve));
    const to = (limitedServer.address() as AddressInfo).port;
    try {
      expect((await get('/anna', 'sites.localhost', {}, to)).status).toBe(200);
      const res = await get('/anna', 'sites.localhost', {}, to);
      expect(res.status).toBe(429);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.headers['content-security-policy']).toBe(SITE_BARE_CSP);
      expect(res.text).toBe('Zu viele Anfragen. Bitte versuche es in einigen Minuten noch einmal.');
    } finally {
      await new Promise<void>((resolve) => limitedServer.close(() => resolve()));
    }
  });

  it('a throwing page is a 500 and never falls through', async () => {
    const res = await get('/boom', 'sites.localhost');
    expect(res.status).toBe(500);
    expect(res.headers['cache-control']).toBe('no-store');
  });
});

describe('own domains', () => {
  it('serves the Website at the root with its own origin', async () => {
    expect(await body(get('/', 'www.anna.de'))).toBe('page @https://www.anna.de');
    expect(await body(get('/impressum', 'WWW.anna.de'))).toBe('impressum @https://www.anna.de');
    expect(await body(get('/?x=1', 'www.anna.de'))).toBe('page x=1 @https://www.anna.de');
    expect(await body(get('/wahlprogramm', 'www.anna.de'))).toBe(
      'wahlprogramm @https://www.anna.de'
    );
  });

  it('the alias redirects to the entered name, keeping path and query', async () => {
    const res = await get('/impressum?a=1', 'anna.de');
    expect(res.status).toBe(301);
    expect(res.headers.location).toBe('https://www.anna.de/impressum?a=1');
  });

  it('never serves another Website or the app under the domain', async () => {
    // `/bernd` asks for Anna's page "bernd", which she does not have — never for Bernd's Website.
    for (const p of ['/bernd', '/anna', '/x', '/api/sites', '/health', '/impressum/x', '/a/b'])
      expect((await get(p, 'www.anna.de')).status).toBe(404);
  });

  it('assets and the media preview still work', async () => {
    expect(await body(get('/_site/site.css', 'www.anna.de'))).toBe('css');
    expect(await body(get('/robots.txt', 'www.anna.de'))).toBe('robots');
    expect(await body(get('/api/share/abcdef123/preview', 'www.anna.de'))).toBe('preview');
  });

  it('unknown hosts still reach the app', async () =>
    expect(await body(get('/x', 'www.bernd.de'))).toBe('app'));
});

describe('customHostPath', () => {
  it('maps the pages onto the handle', () => {
    expect(customHostPath('/', 'anna')).toBe('/anna');
    expect(customHostPath('/wahlprogramm', 'anna')).toBe('/anna/wahlprogramm');
    expect(customHostPath('/bernd', 'anna')).toBe('/anna/bernd');
    expect(customHostPath('/impressum/', 'anna')).toBe('/anna/impressum');
    expect(customHostPath('/datenschutz', 'anna')).toBe('/anna/datenschutz');
    expect(customHostPath('/chat/vote', 'anna')).toBe('/anna/chat/vote');
  });

  it('passes assets and rejects deeper paths', () => {
    expect(customHostPath('/_site/fonts/a.woff2', 'anna')).toBe('/_site/fonts/a.woff2');
    expect(customHostPath('/favicon.ico', 'anna')).toBe('/favicon.ico');
    expect(customHostPath('/anna/impressum', 'anna')).toBeNull();
    expect(customHostPath('/blog', 'anna')).toBe('/anna/blog');
    expect(customHostPath('/blog/feed.xml', 'anna')).toBe('/anna/blog/feed.xml');
    expect(customHostPath('/blog/kategorie/verkehr', 'anna')).toBe('/anna/blog/kategorie/verkehr');
    expect(customHostPath('/sitemap.xml', 'anna')).toBe('/anna/sitemap.xml');
    expect(customHostPath('/blog/kategorie/verkehr/x', 'anna')).toBeNull();
    expect(customHostPath('/themen/x', 'anna')).toBeNull();
    expect(customHostPath('//impressum', 'anna')).toBeNull();
  });
});

describe('createSitesUnavailableGate', () => {
  let fallback: Server;
  let fallbackPort = 0;

  beforeAll(async () => {
    const app = express();
    app.set('trust proxy', 1);
    app.use(createSitesUnavailableGate('sites.localhost'));
    app.use((_req, res) => {
      res.cookie('session', 'secret').send('app');
    });
    fallback = createServer(app);
    await new Promise<void>((resolve) => fallback.listen(0, '127.0.0.1', resolve));
    fallbackPort = (fallback.address() as AddressInfo).port;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => fallback.close(() => resolve()));
  });

  it('answers every sites-host request with the bare 404 and never reaches the app', async () => {
    for (const [p, h, m] of [
      ['/anna', 'sites.localhost', 'GET'],
      ['/anna?x=1', 'www.sites.localhost', 'GET'],
      ['/api/share/abcdef123/preview', 'sites.localhost', 'GET'],
      ['/api/auth/get-session', 'SITES.localhost:3001', 'POST'],
    ] as const) {
      const res = await get(p, h, { method: m }, fallbackPort);
      expect(res.status).toBe(404);
      expect(res.headers['content-security-policy']).toBe(SITE_BARE_CSP);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.headers['set-cookie']).toBeUndefined();
      expect(res.text).not.toBe('app');
    }
  });

  it('leaves other hosts to the app', async () =>
    expect(await body(get('/x', 'app.localhost', {}, fallbackPort))).toBe('app'));
});

describe('isSitesPassthrough', () => {
  it('accepts exactly the preview path', () => {
    expect(isSitesPassthrough('GET', '/api/share/abcdef123/preview')).toBe(true);
    expect(isSitesPassthrough('HEAD', '/api/share/abcdef123/preview')).toBe(true);
    for (const [m, p] of [
      ['GET', '/api/share/abc/preview'],
      ['GET', '/api/share/abcdef123/preview/x'],
      ['PUT', '/api/share/abcdef123/preview'],
      ['GET', '/api/fonts/x.woff2'],
    ] as const)
      expect(isSitesPassthrough(m, p)).toBe(false);
  });
});

describe('siteOrigin', () => {
  it('is https on a real host, whatever the port', () => {
    expect(siteOrigin('grsites.de', 3001)).toBe('https://grsites.de');
  });

  it('is http with the API port on a localhost host', () => {
    expect(siteOrigin('sites.localhost', 3001)).toBe('http://sites.localhost:3001');
    expect(siteOrigin('localhost', 4000)).toBe('http://localhost:4000');
  });

  it('does not treat a host that merely contains localhost as local', () => {
    expect(siteOrigin('localhost.example.org', 3001)).toBe('https://localhost.example.org');
  });
});

describe('server.ts', () => {
  it('mounts the gate before CORS and helmet', () => {
    const src = readFileSync(join(apiRoot, 'server.ts'), 'utf8');
    const gate = src.indexOf('createSitesHostGate(');
    expect(gate).toBeGreaterThan(src.indexOf("app.set('trust proxy', 1)"));
    expect(gate).toBeLessThan(src.indexOf('strictCors(req, res, next)'));
    expect(gate).toBeLessThan(src.indexOf('helmet({'));
  });
});

describe('the contact file of a business card', () => {
  it('passes the gate on the sites host and on an own domain', () => {
    expect(customHostPath('/kontakt.vcf', 'anna')).toBe('/anna/kontakt.vcf');
  });
});
