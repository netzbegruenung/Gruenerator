/**
 * Server-side sharepic rendering: the job the API hands to the render service
 * (`services/canvas-render`), and the service passes on to the render page of
 * the web app (`/render-host`, `window.__renderHost`).
 *
 * The pixels come from the same code that draws every chat card and editor
 * export: the service drives a headless Chromium on that page. There is no
 * second renderer, so nothing here describes how to draw, only what.
 */
import { z } from 'zod';

import { canvasPageDefSchema } from './canvas.js';
import { sharepicChatPropsSchema } from './sharepicCreator.js';

/** A creator draft (chat variant or friend draft): composed on the page, every slide rendered. */
const creatorRenderJobSchema = z.object({
  kind: z.literal('creator'),
  props: sharepicChatPropsSchema,
});

/** A stored canvas document: each page drawn from its state, in page order. */
const pagesRenderJobSchema = z.object({
  kind: z.literal('pages'),
  pages: z.array(canvasPageDefSchema).min(1).max(30),
  /** `canvas_documents.format`; a creator page carries its own size in its state. */
  formatId: z.string().max(64).nullable(),
});

export const canvasRenderJobSchema = z.discriminatedUnion('kind', [
  creatorRenderJobSchema,
  pagesRenderJobSchema,
]);
export type CanvasRenderJob = z.infer<typeof canvasRenderJobSchema>;

/** What the render page answers: PNG data URLs in page order, or why there are none. */
export const canvasRenderPageResultSchema = z.union([
  z.object({ images: z.array(z.string().startsWith('data:image/png;base64,')).min(1) }),
  z.object({ error: z.string() }),
]);
export type CanvasRenderPageResult = z.infer<typeof canvasRenderPageResultSchema>;

/**
 * POST /render on the service. `assetToken` is a short-lived token the API
 * signs for the person the job renders for; the service attaches it to the
 * page's image requests so they load with that person's rights, and only those.
 */
export const canvasRenderRequestSchema = z.object({
  job: canvasRenderJobSchema,
  assetToken: z.string().min(1).max(2048),
});
export type CanvasRenderRequest = z.infer<typeof canvasRenderRequestSchema>;

/** Header the service sets on the page's API requests; read by the API's auth middleware. */
export const CANVAS_RENDER_ASSET_HEADER = 'x-canvas-render-asset-token';

/**
 * Header with the service token (`CANVAS_RENDER_TOKEN`) on every API request of
 * the render page, from its first font load on. It carries no person; the API
 * only lets it skip the origin check on asset reads, because the page's origin
 * inside the compose network (`http://nginx`) is on no CORS allowlist.
 */
export const CANVAS_RENDER_SERVICE_HEADER = 'x-canvas-render-service-token';

/**
 * POST /render-html on the service: one self-contained HTML document, drawn with
 * JavaScript disabled and every request but `data:` blocked. For markup a model
 * wrote (free sharepics over MCP) — it must never run inside `/render-host`,
 * whose requests carry a person's read rights. The document measures itself by
 * convention: text is read from the element with id `slide`.
 */
export const canvasRenderHtmlRequestSchema = z.object({
  html: z.string().min(1).max(4_800_000),
  width: z.number().int().min(200).max(2000),
  height: z.number().int().min(200).max(2000),
});
export type CanvasRenderHtmlRequest = z.infer<typeof canvasRenderHtmlRequestSchema>;

/** One visible text node: what it says, in what colour and size, and where its lines sit. */
export const canvasRenderTextSchema = z.object({
  text: z.string(),
  color: z.tuple([z.number(), z.number(), z.number()]),
  /** How opaque the letters are: the colour's alpha times the opacity around it. */
  alpha: z.number(),
  size: z.number(),
  /** Which block element it belongs to; two nodes of one paragraph share the number. */
  block: z.number().int(),
  boxes: z.array(z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() })),
});
export type CanvasRenderText = z.infer<typeof canvasRenderTextSchema>;

/** `bare` is the same picture with all text invisible, for measuring contrast. */
export const canvasRenderHtmlResultSchema = z.union([
  z.object({
    image: z.string().startsWith('data:image/png;base64,'),
    bare: z.string().startsWith('data:image/png;base64,'),
    texts: z.array(canvasRenderTextSchema),
  }),
  z.object({ error: z.string() }),
]);
export type CanvasRenderHtmlResult = z.infer<typeof canvasRenderHtmlResultSchema>;
