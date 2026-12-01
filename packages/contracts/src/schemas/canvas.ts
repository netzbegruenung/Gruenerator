/**
 * Zod schemas for the canvas-document CRUD endpoints (`/api/canvas`).
 * Source of truth for the request/response shapes; mirrors the responses the
 * legacy `canvasController.ts` returned so the frontend swap is transport-only.
 *
 * NOTE on `format` / `template_type`: kept free `z.string()`, NOT a z.enum. The
 * closed format set lives in `packages/canvas-editor/src/formats`, which this
 * dependency-light package cannot import; the server router validates `format`
 * against `getServerFormat()` at the boundary (same pattern as user-agent
 * `enabledTools`).
 *
 * NOTE on `initial_state`: stays `z.record(z.unknown())` — canvas state is
 * genuinely heterogeneous per template (dreizeilen / zitat / info / freeform /
 * presentation), so this is a legitimate open boundary, not a gap to close.
 */
import { z } from 'zod';

import { canvasAiOperationSchema } from './canvasAi.js';
import { canvasTemplateTypeSchema } from './canvasTemplateDescriptors.js';
import { sharepicFormatSchema } from './sharepicCreator.js';

// ── Shared shapes ──────────────────────────────────────────────────────────

/** Mirrors `PermissionEntry` in apps/api/routes/docs/types.ts. */
export const canvasPermissionEntrySchema = z.object({
  level: z.enum(['owner', 'editor', 'viewer']),
  granted_at: z.string(),
  granted_by: z.string().optional(),
});

/** Mirrors `DocumentPermissions`: a map keyed by userId. */
export const canvasPermissionsSchema = z.record(z.string(), canvasPermissionEntrySchema);

/** The canvas document as returned by list / get / create. */
export const canvasDocumentSchema = z.object({
  id: z.string(),
  title: z.string(),
  created_by: z.string(),
  created_at: z.string(),
  updated_at: z.string(),
  permissions: canvasPermissionsSchema.nullable(),
  is_public: z.boolean(),
  share_mode: z.enum(['private', 'authenticated', 'public']).optional(),
  template_type: z.string(),
  base_template_id: z.string().nullable(),
  thumbnail_url: z.string().nullable(),
  page_count: z.number().int(),
  initial_state: z.record(z.string(), z.unknown()),
  format: z.string(),
  creator_name: z.string().nullable().optional(),
  /** Whether the reader may write; set by the single read, from the same rule the collab connection enforces. */
  can_edit: z.boolean().optional(),
});

export type CanvasDocument = z.infer<typeof canvasDocumentSchema>;

/**
 * List rows omit `initial_state`: the full canvas JSONB (all pages/elements)
 * would make GET /api/canvas scale with total canvas count while list
 * consumers only render metadata cards.
 */
export const canvasListItemSchema = canvasDocumentSchema.omit({ initial_state: true });

export type CanvasListItem = z.infer<typeof canvasListItemSchema>;

// ── Request bodies ─────────────────────────────────────────────────────────

export const createCanvasBodySchema = z.object({
  title: z.string().optional(),
  template_type: z.string(),
  base_template_id: z.string().optional(),
  initial_state: z.record(z.string(), z.unknown()).optional(),
  page_count: z.number().int().positive().optional(),
  // Free string by design (see NOTE above); the server checks `print-*` ids against its format registry.
  format: z.string().optional(),
  /** Gleich ins Projekt legen (Freigabe mit Schreibrecht, in derselben Transaktion). */
  groupId: z.string().uuid().optional(),
});

export type CreateCanvasBody = z.infer<typeof createCanvasBodySchema>;

/**
 * POST /api/canvas/from-variant — server-authoritative mint of an unminted chat
 * sharepic variant. The server seeds the Yjs formState from the FULL
 * `initial_props` (lossless, unlike the old client mint), binds it to the
 * thread/variant (idempotent — a re-open or a later chat edit reuse the same
 * canvas), and returns the canvasId to open at `/studio/canvas/:id`. Only a
 * caller who may write the thread binds, and only a variant the thread holds;
 * a read-only viewer gets an unbound canvas of their own, no access is a 404.
 */
export const canvasFromVariantBodySchema = z.object({
  canvasType: canvasTemplateTypeSchema,
  initialProps: z.record(z.string(), z.unknown()),
  threadId: z.string(),
  variantId: z.string(),
  // Canvas format of composed freeform pages (creator sharepics); legacy templates omit it.
  format: sharepicFormatSchema.optional(),
  // Canvas title the client derived (creator headline); without it the server derives one.
  title: z.string().trim().min(1).max(120).optional(),
});

export type CanvasFromVariantBody = z.infer<typeof canvasFromVariantBodySchema>;

/**
 * POST /api/canvas/generate-deck — a presentation from a prompt, as a canvas
 * deck (`slide-16-9`, CD layouts). The "KI-Präsentation" button of the docs page.
 */
export const generateCanvasDeckBodySchema = z.object({
  prompt: z.string().trim().min(3).max(20_000),
});

export type GenerateCanvasDeckBody = z.infer<typeof generateCanvasDeckBodySchema>;

export const canvasFromVariantResponseSchema = z.object({
  canvasId: z.string(),
});

export const updateCanvasBodySchema = z.object({
  title: z.string().optional(),
  thumbnail_url: z.string().optional(),
  page_count: z.number().int().positive().optional(),
  format: z.string().optional(),
});

export type UpdateCanvasBody = z.infer<typeof updateCanvasBodySchema>;

/** One page of a canvas as the editor holds it: its id, its template and that template's state. */
export const canvasPageDefSchema = z.object({
  id: z.string(),
  configId: z.string(),
  state: z.record(z.string(), z.unknown()),
});

export type CanvasPageDef = z.infer<typeof canvasPageDefSchema>;

/** PUT /api/canvas/:id/pages — replaces the whole page set of a canvas (autosave of a draft). */
export const replaceCanvasPagesBodySchema = z.object({
  pages: z.array(canvasPageDefSchema).min(1),
  format: z.string().optional(),
});

export type ReplaceCanvasPagesBody = z.infer<typeof replaceCanvasPagesBodySchema>;

export const resizeCanvasBodySchema = z.object({
  formatId: z.string(),
  title: z.string().optional(),
});

export type ResizeCanvasBody = z.infer<typeof resizeCanvasBodySchema>;

// ── Response wrappers ──────────────────────────────────────────────────────

export const canvasListResponseSchema = z.array(canvasListItemSchema);

export const canvasMessageResponseSchema = z.object({
  message: z.string(),
});

/** resize → 201 { newCanvasId }. */
export const canvasResizeResponseSchema = z.object({
  newCanvasId: z.string(),
});

/** clone → 201 { newCanvasId, accessMethod? }. */
export const canvasCloneResponseSchema = z.object({
  newCanvasId: z.string(),
  accessMethod: z.string().optional(),
});

/**
 * Why the collab service refused a canvas write on purpose (retrying changes nothing):
 * `CANVAS_DOCUMENT_NEWER` (409) — the document was saved by a newer editor than the server can
 * write (or, for a read, read), `CANVAS_STATE_UNWRITABLE` (400) — a value the canvas cannot store.
 */
export const canvasWriteRefusalCodeSchema = z.enum([
  'CANVAS_DOCUMENT_NEWER',
  'CANVAS_STATE_UNWRITABLE',
]);
export type CanvasWriteRefusalCode = z.infer<typeof canvasWriteRefusalCodeSchema>;

/** Error body shared by all canvas endpoints: `{ error, details?, code? }`. */
export const canvasErrorResponseSchema = z.object({
  error: z.string(),
  details: z.string().optional(),
  code: canvasWriteRefusalCodeSchema.optional(),
});

// ── Live state & chat-edit version history ─────────────────────────────────

/**
 * getState → current merged canvas state. `source` says where it came from:
 * the live/persisted Yjs document or the `initial_state` fallback (doc never
 * opened, or Hocuspocus unreachable). `version` is the latest chat-edit
 * version number, null when the canvas has no version rows.
 */
export const canvasStateResponseSchema = z.object({
  state: z.record(z.string(), z.unknown()),
  source: z.enum(['yjs', 'initial_state']),
  version: z.number().int().nullable(),
  /** Per-slide states for multi-page (deck) canvases, in page order. */
  pages: z.array(z.record(z.string(), z.unknown())).nullish(),
  /**
   * Every page with its template, in page order — only when asked for with
   * `?pages=defs`. A canvas without a page list comes as one page of its
   * `template_type`. `pages` above drops the templates and, outside decks, the
   * other pages; whoever copies a design's pages reads this.
   */
  pageDefs: z.array(canvasPageDefSchema).nullish(),
});

export const canvasStateQuerySchema = z.object({
  pages: z.literal('defs').optional(),
});

export type CanvasStateResponse = z.infer<typeof canvasStateResponseSchema>;

export const canvasVersionEntrySchema = z.object({
  version: z.number().int(),
  summary: z.string().nullable(),
  origin: z.enum(['mint', 'chat-edit', 'restore']),
  created_at: z.string(),
});

export type CanvasVersionEntry = z.infer<typeof canvasVersionEntrySchema>;

export const canvasVersionListResponseSchema = z.object({
  versions: z.array(canvasVersionEntrySchema),
});

export const canvasVersionResponseSchema = z.object({
  version: z.number().int(),
  state: z.record(z.string(), z.unknown()),
  summary: z.string().nullable(),
});

/** restore → the snapshot re-applied as a NEW version. */
export const canvasRestoreResponseSchema = z.object({
  version: z.number().int(),
  state: z.record(z.string(), z.unknown()),
});

/**
 * POST /api/canvas/:id/sharepic-ops — panel quick edit. The operations are the
 * chat edit's own vocabulary, applied through the same server door; the 200
 * body is the `sharepic_updated` event payload (`sharepicUpdatedEventSchema`);
 * its `variantId` is empty — the caller applies it to the variant it holds.
 */
export const canvasSharepicOpsBodySchema = z.object({
  canvasType: canvasTemplateTypeSchema,
  operations: z.array(canvasAiOperationSchema).min(1).max(20),
});

export type CanvasSharepicOpsBody = z.infer<typeof canvasSharepicOpsBodySchema>;
