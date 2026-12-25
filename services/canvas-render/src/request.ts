/**
 * The envelope of `POST /render`. The job itself is checked by the render page
 * against `canvasRenderJobSchema`; the service only needs to know it has an
 * object to hand over and a token to attach. The shapes mirror
 * `@gruenerator/contracts` `canvasRender.ts`, held equal by `request.vitest.ts`
 * (the image builds without the workspace packages, like reel-render).
 */
import { type HtmlRenderInput } from './htmlRender.js';

export interface RenderRequest {
  job: Record<string, unknown>;
  assetToken: string;
}

export type RenderPageResult = { images: string[] } | { error: string };

/** A deck of 30 creator slides with photos stays far below this. */
export const MAX_BODY_BYTES = 5 * 1024 * 1024;

/** The body is over `MAX_BODY_BYTES`; the route answers 413, not 400. */
export class BodyTooLargeError extends Error {
  constructor() {
    super(`body larger than ${MAX_BODY_BYTES} bytes`);
    this.name = 'BodyTooLargeError';
  }
}

/**
 * Reads a JSON body of at most `maxBytes`. A declared `content-length` above the
 * limit fails before a byte is read; a body that grows past it while streaming
 * fails as soon as it does. Malformed JSON throws the parser's `SyntaxError`.
 */
export async function readJsonBody(
  body: AsyncIterable<Buffer>,
  contentLength: string | undefined,
  maxBytes: number = MAX_BODY_BYTES
): Promise<unknown> {
  if (contentLength !== undefined && Number(contentLength) > maxBytes) {
    throw new BodyTooLargeError();
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of body) {
    size += chunk.length;
    if (size > maxBytes) throw new BodyTooLargeError();
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export function parseRenderRequest(value: unknown): RenderRequest | null {
  if (typeof value !== 'object' || value === null) return null;
  const { job, assetToken } = value as Record<string, unknown>;
  if (typeof job !== 'object' || job === null || Array.isArray(job)) return null;
  if (typeof assetToken !== 'string' || assetToken.length === 0 || assetToken.length > 2048) {
    return null;
  }
  return { job: job as Record<string, unknown>, assetToken };
}

/** Mirrors `canvasRenderHtmlRequestSchema`. */
export function parseHtmlRenderRequest(value: unknown): HtmlRenderInput | null {
  if (typeof value !== 'object' || value === null) return null;
  const { html, width, height } = value as Record<string, unknown>;
  const side = (n: unknown): n is number =>
    typeof n === 'number' && Number.isInteger(n) && n >= 200 && n <= 2000;
  if (typeof html !== 'string' || html.length === 0 || html.length > 4_800_000) return null;
  return side(width) && side(height) ? { html, width, height } : null;
}

export function isRenderPageResult(value: unknown): value is RenderPageResult {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  if (typeof v.error === 'string') return true;
  return Array.isArray(v.images) && v.images.every((image) => typeof image === 'string');
}

/** Header the API's auth middleware reads (`CANVAS_RENDER_ASSET_HEADER`). */
export const ASSET_TOKEN_HEADER = 'x-canvas-render-asset-token';
/** Header with the service token; lets the API skip the origin check (`CANVAS_RENDER_SERVICE_HEADER`). */
export const SERVICE_TOKEN_HEADER = 'x-canvas-render-service-token';
