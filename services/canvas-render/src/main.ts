/**
 * Sharepic render service. Internal HTTP:
 *
 *   POST /render   header `x-internal-token`, body `{ job, assetToken }`
 *                  → 200 `{ images }` | 422 `{ error }` | 503 not ready
 *   GET  /health   → 200 once the render page has loaded with its fonts
 *
 * Callers: only the API (`apps/api/services/canvasRender/`). Never expose it:
 * the token is the only gate, and the page renders whatever document it gets.
 */
import { timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';

import { Renderer } from './renderer.js';
import { parseRenderRequest } from './request.js';

const token = process.env.CANVAS_RENDER_TOKEN;
if (!token) throw new Error('CANVAS_RENDER_TOKEN is not set');
const webUrl = process.env.CANVAS_RENDER_WEB_URL;
if (!webUrl) throw new Error('CANVAS_RENDER_WEB_URL is not set');

const port = Number(process.env.PORT ?? 3020);
const host = process.env.HOST ?? '127.0.0.1';
/** A deck of 30 creator slides with photos stays far below this. */
const MAX_BODY_BYTES = 5 * 1024 * 1024;

const renderer = new Renderer({
  webUrl,
  serviceToken: token,
  imageHosts: (process.env.CANVAS_RENDER_IMAGE_HOSTS ?? 'images.unsplash.com')
    .split(',')
    .map((h) => h.trim())
    .filter(Boolean),
  executablePath: process.env.CHROMIUM_PATH ?? null,
  jobTimeoutMs: Number(process.env.CANVAS_RENDER_JOB_TIMEOUT_MS ?? 60_000),
  readyTimeoutMs: 60_000,
  recycleEvery: Number(process.env.CANVAS_RENDER_RECYCLE_EVERY ?? 50),
});

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

function authorized(req: IncomingMessage): boolean {
  const given = req.headers['x-internal-token'];
  if (typeof given !== 'string' || !token) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY_BYTES) throw new Error('body too large');
    chunks.push(chunk as Buffer);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

const server = createServer((req, res) => {
  void (async () => {
    if (req.method === 'GET' && req.url === '/health') {
      send(res, renderer.ready ? 200 : 503, { ready: renderer.ready });
      return;
    }
    if (req.method !== 'POST' || req.url !== '/render') {
      send(res, 404, { error: 'not found' });
      return;
    }
    if (!authorized(req)) {
      send(res, 401, { error: 'unauthorized' });
      return;
    }
    let request: ReturnType<typeof parseRenderRequest>;
    try {
      request = parseRenderRequest(await readJson(req));
    } catch (err) {
      send(res, 400, { error: (err as Error).message });
      return;
    }
    if (!request) {
      send(res, 400, { error: 'expected { job, assetToken }' });
      return;
    }
    const started = Date.now();
    try {
      const result = await renderer.render(request.job, request.assetToken);
      const ms = Date.now() - started;
      if ('error' in result) {
        console.warn(`[canvas-render] job failed after ${ms} ms: ${result.error}`);
        send(res, 422, result);
        return;
      }
      console.log(`[canvas-render] rendered ${result.images.length} image(s) in ${ms} ms`);
      send(res, 200, result);
    } catch (err) {
      console.error('[canvas-render] render crashed:', (err as Error).message);
      send(res, 503, { error: (err as Error).message });
    }
  })();
});

async function main(): Promise<void> {
  server.listen(port, host, () => console.log(`[canvas-render] listening on ${host}:${port}`));
  // Listen first, so /health answers 503 while the page loads instead of refusing.
  await renderer.start();
  console.log('[canvas-render] render page ready');
}

const shutdown = () => {
  server.close();
  void renderer.stop().finally(() => process.exit(0));
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

main().catch((err: unknown) => {
  console.error('[canvas-render] start failed:', err);
  process.exit(1);
});
