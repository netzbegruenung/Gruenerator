import { readFileSync } from 'node:fs';
import { type Server } from 'node:http';
import { type AddressInfo } from 'node:net';
import path from 'node:path';

import express from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const lookup = vi.hoisted(() => vi.fn());
vi.mock('../../services/linkPreview/resolvers.js', () => ({
  matchSharePage: (pagePath: string) => (pagePath.startsWith('/e/') ? lookup : null),
}));
vi.mock('../../config/env.js', () => ({ env: { WEB_BASE_URL: 'https://gruenerator.eu' } }));

const { createPreviewPageRouter } = await import('./previewPageRouter.js');

const indexHtml = readFileSync(
  path.resolve(import.meta.dirname, '../../../web/index.html'),
  'utf8'
);
const fetchShell = vi.fn();

let server: Server;
let base: string;

beforeAll(async () => {
  const app = express();
  // Stand-in for the API's helmet.
  app.use((_req, res, next) => {
    res.setHeader('Content-Security-Policy', "default-src 'self'");
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    next();
  });
  app.use('/api/preview/page', createPreviewPageRouter(fetchShell));
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/preview/page`;
});
afterAll(() => server.close());

beforeEach(() => {
  lookup.mockReset();
  fetchShell.mockReset();
  fetchShell.mockResolvedValue({
    html: indexHtml,
    headers: {
      'content-security-policy': 'frame-ancestors *',
      'cache-control': 'no-cache',
      'referrer-policy': 'strict-origin-when-cross-origin',
    },
  });
});

describe('GET /api/preview/page/*', () => {
  it('writes the shared item into the shell and answers with the web headers', async () => {
    lookup.mockResolvedValue({
      title: 'Wärmepumpe',
      description: 'Kurz erklärt.',
      image: '/api/explainables/shared/tok/images/0',
    });
    const res = await fetch(`${base}/e/tok?embedded=1`);
    const html = await res.text();

    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/^text\/html/);
    expect(html).toContain('<title>Wärmepumpe – Grünerator</title>');
    expect(html).toContain(
      'property="og:image" content="https://gruenerator.eu/api/explainables/shared/tok/images/0"'
    );
    expect(html).toContain('<div id="root">');
    expect(fetchShell).toHaveBeenCalledWith('/e/tok', expect.any(String));

    expect(res.headers.get('content-security-policy')).toBe('frame-ancestors *');
    expect(res.headers.get('cache-control')).toBe('no-cache');
    expect(res.headers.get('x-frame-options')).toBeNull();
    expect(res.headers.get('cross-origin-opener-policy')).toBeNull();
    expect(res.headers.get('x-robots-tag')).toBe('noindex');
  });

  it('serves the unmodified shell when there is nothing to show', async () => {
    lookup.mockResolvedValue(null);
    const res = await fetch(`${base}/e/tok`);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(indexHtml);
    expect(res.headers.get('x-robots-tag')).toBe('noindex');
  });

  it('serves the unmodified shell when the lookup throws', async () => {
    lookup.mockRejectedValue(new Error('db down'));
    const res = await fetch(`${base}/e/tok`);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(indexHtml);
  });

  it('answers 502 without a shell, so nginx falls back to the web container', async () => {
    fetchShell.mockRejectedValue(new Error('web timed out'));
    const res = await fetch(`${base}/e/tok`);
    expect(res.status).toBe(502);
    expect(lookup).not.toHaveBeenCalled();
  });

  it('refuses any path that is not a share page without fetching it', async () => {
    const res = await fetch(`${base}/api/internal/secret`);
    expect(res.status).toBe(404);
    expect(fetchShell).not.toHaveBeenCalled();
  });
});
