/**
 * Rembg integration
 * Calls the self-hosted rembg sidecar container for background removal.
 * See: https://github.com/danielgatis/rembg (HTTP server mode: `rembg s`)
 *
 * Mirror of the docling-serve integration in OcrService/doclingIntegration.ts.
 */

import sharp from 'sharp';

import { env } from '../../config/env.js';

/**
 * In development without REMBG_URL, fall back to the local stand-in
 * (`pnpm dev:rembg`); every other environment keeps the compose sidecar.
 */
export function resolveRembgUrl(rembgUrl: string | undefined, nodeEnv: string): string {
  if (rembgUrl) return rembgUrl;
  return nodeEnv === 'development' ? 'http://127.0.0.1:7070' : 'http://rembg:7000';
}

const REMBG_BASE_URL = resolveRembgUrl(env.REMBG_URL, env.NODE_ENV);

const REMBG_TIMEOUT_MS = 60_000;

/**
 * Named explicitly because the server default moved to `bria-rmbg`, which takes
 * more than 10 GB for one image and pushed the production host out of memory.
 * The container preloads this model (Salt compose file); keep both in step.
 */
const REMBG_MODEL = 'isnet-general-use';

/** Long edge of an A4 page at 300 dpi, the largest use of a cut-out we plan for. */
const MAX_EDGE_PX = 3508;

/** Shrinks larger photos; whatever sharp cannot read goes to rembg unchanged. */
async function limitImageSize(image: Buffer): Promise<Buffer> {
  try {
    const { width, height } = await sharp(image).metadata();
    if (Math.max(width, height) <= MAX_EDGE_PX) return image;
    return await sharp(image)
      .rotate()
      .resize(MAX_EDGE_PX, MAX_EDGE_PX, { fit: 'inside' })
      .toBuffer();
  } catch {
    return image;
  }
}

/**
 * One image at a time per API worker. Every parallel image costs rembg about
 * 2 GB, however small it is, and its container is limited to 6 GB.
 */
let queue: Promise<unknown> = Promise.resolve();

function enqueue<T>(job: () => Promise<T>): Promise<T> {
  const result = queue.then(job);
  queue = result.catch(() => null);
  return result;
}

function isConnectionRefused(error: unknown): boolean {
  const cause =
    error instanceof Error ? (error as Error & { cause?: { code?: string } }).cause : undefined;
  return cause?.code === 'ECONNREFUSED';
}

/**
 * Send an image buffer to rembg and receive a transparent PNG buffer back.
 * The PNG response body is the raw bytes (image/png) — no JSON wrapper.
 */
export function removeBackgroundWithRembg(
  imageBuffer: Buffer,
  fileName = 'image.png'
): Promise<Buffer> {
  return enqueue(async () => requestCutOut(await limitImageSize(imageBuffer), fileName));
}

async function requestCutOut(imageBuffer: Buffer, fileName: string): Promise<Buffer> {
  const startTime = Date.now();

  try {
    const formData = new FormData();
    formData.append('file', new Blob([new Uint8Array(imageBuffer)]), fileName);
    formData.append('model', REMBG_MODEL);

    console.log(
      `[Rembg] POST ${REMBG_BASE_URL}/api/remove (${imageBuffer.length} bytes, file=${fileName})`
    );

    const response = await fetch(`${REMBG_BASE_URL}/api/remove`, {
      method: 'POST',
      body: formData,
      signal: AbortSignal.timeout(REMBG_TIMEOUT_MS),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => 'unknown');
      throw new Error(`Rembg API returned ${response.status}: ${errorText}`);
    }

    const arrayBuffer = await response.arrayBuffer();
    const elapsed = Date.now() - startTime;
    console.log(`[Rembg] OK after ${elapsed}ms, ${arrayBuffer.byteLength} bytes returned`);
    return Buffer.from(arrayBuffer);
  } catch (error) {
    const elapsed = Date.now() - startTime;
    const errMsg = error instanceof Error ? error.message : String(error);
    const refused = env.NODE_ENV === 'development' && isConnectionRefused(error);
    console.error(
      `[Rembg] FAILED after ${elapsed}ms: ${errMsg}` +
        (refused
          ? ` — rembg not reachable at ${REMBG_BASE_URL}; start it with \`pnpm dev:rembg\``
          : '')
    );
    throw new Error(`Background removal failed: ${errMsg}`);
  }
}

/**
 * Check if the rembg sidecar is healthy and reachable.
 * Rembg's HTTP server exposes `/api` for the OpenAPI docs page; a 200 there
 * means the process is up.
 */
export async function isRembgAvailable(): Promise<boolean> {
  try {
    const response = await fetch(`${REMBG_BASE_URL}/api`, {
      signal: AbortSignal.timeout(5000),
    });
    return response.ok;
  } catch {
    return false;
  }
}
