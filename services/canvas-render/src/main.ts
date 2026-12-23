/**
 * Sharepic render service. Internal HTTP:
 *
 *   POST /render   header `x-internal-token`, body `{ job, assetToken }`
 *                  → 200 `{ images }` | 422 `{ error }` | 413 body too large
 *                  | 503 not ready, queue full or shutting down
 *   POST /render-html  same header, body `{ html, width, height }`
 *                  → 200 `{ image, bare, texts }` | 422 `{ error }` (see `htmlRender.ts`)
 *   GET  /health   → 200 once the render page has loaded with its fonts
 *
 * Callers: only the API (`apps/api/services/canvasRender/`). Never expose it:
 * the token is the only gate, and the page renders whatever document it gets.
 */
import { timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';

import { JobAbortedError, QueueFullError } from './jobQueue.js';
import { Renderer } from './renderer.js';
import {
  BodyTooLargeError,
  parseHtmlRenderRequest,
  parseRenderRequest,
  readJsonBody,
} from './request.js';

const token = process.env.CANVAS_RENDER_TOKEN;
if (!token) throw new Error('CANVAS_RENDER_TOKEN is not set');
const webUrl = process.env.CANVAS_RENDER_WEB_URL;
if (!webUrl) throw new Error('CANVAS_RENDER_WEB_URL is not set');

const port = Number(process.env.PORT ?? 3020);
const host = process.env.HOST ?? '127.0.0.1';
/**
 * How long a shutdown waits for the job in flight and those queued. Below
 * Docker's default stop grace of 10 s, so the drain finishes before SIGKILL;
 * a creator job takes 1-3 s, a 15-slide deck about 9 s.
 */
const SHUTDOWN_GRACE_MS = 8_000;
let stopping = false;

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
  maxQueue: Number(process.env.CANVAS_RENDER_MAX_QUEUE ?? 8),
});

function send(
  res: ServerResponse,
  status: number,
  body: unknown,
  headers: Record<string, string> = {}
): void {
  // The caller may have gone away while the job ran; nobody is left to answer.
  if (res.destroyed || res.writableEnded) return;
  res.writeHead(status, { 'content-type': 'application/json', ...headers });
  res.end(JSON.stringify(body));
}

function authorized(req: IncomingMessage): boolean {
  const given = req.headers['x-internal-token'];
  if (typeof given !== 'string' || !token) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

const server = createServer((req, res) => {
  void (async () => {
    if (req.method === 'GET' && req.url === '/health') {
      const ready = renderer.ready && !stopping;
      send(res, ready ? 200 : 503, { ready });
      return;
    }
    const isHtml = req.url === '/render-html';
    if (req.method !== 'POST' || (req.url !== '/render' && !isHtml)) {
      send(res, 404, { error: 'not found' });
      return;
    }
    if (!authorized(req)) {
      send(res, 401, { error: 'unauthorized' });
      return;
    }
    if (stopping) {
      send(res, 503, { error: 'shutting down' });
      return;
    }
    let body: unknown;
    try {
      body = await readJsonBody(req as AsyncIterable<Buffer>, req.headers['content-length']);
    } catch (err) {
      // Stop reading: the rest of an oversized body is not worth receiving.
      const tooLarge = err instanceof BodyTooLargeError;
      send(
        res,
        tooLarge ? 413 : 400,
        { error: (err as Error).message },
        tooLarge ? { connection: 'close' } : {}
      );
      return;
    }
    const request = isHtml ? null : parseRenderRequest(body);
    const htmlRequest = isHtml ? parseHtmlRenderRequest(body) : null;
    if (!request && !htmlRequest) {
      send(res, 400, {
        error: isHtml ? 'expected { html, width, height }' : 'expected { job, assetToken }',
      });
      return;
    }
    // `close` before the answer is finished means the caller went away.
    const gone = new AbortController();
    res.on('close', () => {
      if (!res.writableFinished) gone.abort();
    });
    const started = Date.now();
    try {
      const result = htmlRequest
        ? await renderer.renderHtml(htmlRequest, gone.signal)
        : await renderer.render(request!.job, request!.assetToken, gone.signal);
      const ms = Date.now() - started;
      if ('error' in result) {
        console.warn(`[canvas-render] job failed after ${ms} ms: ${result.error}`);
        send(res, 422, result);
        return;
      }
      const count = 'images' in result ? result.images.length : 1;
      console.log(`[canvas-render] rendered ${count} image(s) in ${ms} ms`);
      send(res, 200, result);
    } catch (err) {
      if (err instanceof JobAbortedError) {
        console.log('[canvas-render] skipped a job whose caller went away');
        return;
      }
      if (err instanceof QueueFullError) {
        console.warn(`[canvas-render] refused a job: ${err.message}`);
        send(res, 503, { error: 'render queue is full' }, { 'retry-after': '5' });
        return;
      }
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
  // A second signal means "now".
  if (stopping) process.exit(1);
  stopping = true;
  server.close();
  void (async () => {
    const drained = await renderer.drain(SHUTDOWN_GRACE_MS);
    if (!drained) console.warn('[canvas-render] shutting down with jobs still running');
    await renderer.stop();
    process.exit(0);
  })();
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

main().catch((err: unknown) => {
  console.error('[canvas-render] start failed:', err);
  process.exit(1);
});
