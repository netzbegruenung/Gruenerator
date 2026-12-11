/**
 * The envelope of `POST /render`. The job itself is checked by the render page
 * against `canvasRenderJobSchema`; the service only needs to know it has an
 * object to hand over and a token to attach. The shapes mirror
 * `@gruenerator/contracts` `canvasRender.ts`, held equal by `request.vitest.ts`
 * (the image builds without the workspace packages, like reel-render).
 */

export interface RenderRequest {
  job: Record<string, unknown>;
  assetToken: string;
}

export type RenderPageResult = { images: string[] } | { error: string };

export function parseRenderRequest(value: unknown): RenderRequest | null {
  if (typeof value !== 'object' || value === null) return null;
  const { job, assetToken } = value as Record<string, unknown>;
  if (typeof job !== 'object' || job === null || Array.isArray(job)) return null;
  if (typeof assetToken !== 'string' || assetToken.length === 0 || assetToken.length > 2048) {
    return null;
  }
  return { job: job as Record<string, unknown>, assetToken };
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
