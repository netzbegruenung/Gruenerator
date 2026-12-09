/**
 * A chat edit stamps `canvasId` onto the persisted variant: from then on the
 * canvas, not the variant, is the sharepic. A trashed canvas keeps its row for
 * 30 days, so the stamp outlives it — and every reader that trusted it sent the
 * person (or the next edit) to a document Hocuspocus refuses. Readers of stored
 * variants therefore drop stamps of canvases that are no longer live, here,
 * before anything else looks at them. The stored message is left alone: a
 * restore from the trash brings the stamp back to life.
 */
import { createLogger } from '../../../utils/logger.js';

import { isSharepicVariantTool } from './sharepicToolCalls.js';

const log = createLogger('SharepicCanvasStamps');

type Pg = { query: (sql: string, params: unknown[]) => Promise<unknown> };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Every variant of every sharepic call in a parsed `tool_results` object that carries a stamp. */
function stampedVariants(meta: unknown): Array<{ canvasId?: unknown }> {
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return [];
  const toolCalls = (meta as { toolCalls?: unknown }).toolCalls;
  if (!Array.isArray(toolCalls)) return [];
  return toolCalls.flatMap((tc: { toolName?: string; result?: { variants?: unknown } | null }) => {
    const variants = tc?.result?.variants;
    if (!isSharepicVariantTool(tc?.toolName) || !Array.isArray(variants)) return [];
    return (variants as Array<{ canvasId?: unknown } | null>).filter(
      (v): v is { canvasId?: unknown } => v != null && typeof v === 'object' && 'canvasId' in v
    );
  });
}

/** Canvas ids among `ids` whose document still exists and is not in the trash. */
export async function liveCanvasIds(pg: Pg, ids: readonly string[]): Promise<Set<string>> {
  const candidates = [...new Set(ids)].filter((id) => UUID_RE.test(id));
  if (candidates.length === 0) return new Set();
  const rows = (await pg.query(
    `SELECT id::text AS id FROM collaborative_documents
      WHERE id = ANY($1::uuid[]) AND deleted_at IS NULL`,
    [candidates]
  )) as Array<{ id: string }>;
  return new Set(rows.map((r) => r.id.toLowerCase()));
}

/**
 * Removes, in place, the `canvasId` of every variant in `metas` (parsed
 * `tool_results` objects) whose canvas is trashed or gone. Fails open: when the
 * lookup fails the stamps stay, which is the behaviour before this check.
 */
export async function dropDeadCanvasStamps(pg: Pg, metas: readonly unknown[]): Promise<void> {
  const stamped = metas.flatMap(stampedVariants);
  if (stamped.length === 0) return;
  let live: Set<string>;
  try {
    live = await liveCanvasIds(
      pg,
      stamped.flatMap((v) => (typeof v.canvasId === 'string' ? [v.canvasId] : []))
    );
  } catch (err) {
    log.warn(`Canvas liveness lookup failed, keeping stamps: ${err}`);
    return;
  }
  for (const v of stamped) {
    if (typeof v.canvasId !== 'string' || !live.has(v.canvasId.toLowerCase())) delete v.canvasId;
  }
}
