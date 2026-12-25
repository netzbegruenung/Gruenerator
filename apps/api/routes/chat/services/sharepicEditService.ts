/**
 * sharepic_edit intent: full natural-language editing of a chat-generated
 * sharepic ("Zeile 2 kürzer", "anderes Hintergrundbild", "Balken nach oben").
 *
 * Flow per edit turn:
 *   resolve target variant → lazy-mint canvas document (first edit only) →
 *   fetch fresh state (Yjs-aware) → op planner (runCanvasEditDecision) → validate ops
 *   against the template descriptor → resolve stock-image queries → apply
 *   patch via canvasStateService (live-broadcasts into open studio tabs) →
 *   version snapshot → SSE `sharepic_updated` → persist a compact tool result.
 *
 * Context discipline: the thread only ever stores `{ canvasId, variantId,
 * version, summary, canvasType }` per edit — current state is re-fetched
 * fresh each turn and travels to the client via SSE only.
 */
import {
  buildSharepicSnapshot,
  CANVAS_TEMPLATE_FIELDS,
  getSharepicTemplateDescriptor,
  getSharepicVariantLabel,
  applySharepicBackground,
  applySharepicTextEdits,
  parseSharepicChatProps,
  sharepicFormatForSize,
  sharepicSizeLabel,
  sharepicOpsToStatePatch,
  type SharepicChatProps,
  type SharepicQuickEditBody,
  type CanvasAiOperation,
  type SharepicRegion,
  type SharepicSpec,
  type SharepicTemplateDescriptor,
} from '@gruenerator/contracts';
import sharp from 'sharp';

import { getPostgresInstance } from '../../../database/services/PostgresService.js';
import { escapeRegExp } from '../../../services/BaseSearchService/textUtils.js';
import { baseForPatch } from '../../../services/canvas/canvasPatchBase.js';
import {
  checkCanvasWriteAccess,
  createCanvas,
  formatChangeCrossesCategory,
  updateCanvas,
} from '../../../services/canvas/canvasRepository.js';
import {
  applyCanvasStatePatch,
  applyDeckChanges,
  getCurrentCanvasState,
  seedCanvasPages,
  type CanvasPageDef,
} from '../../../services/canvas/canvasStateService.js';
import {
  insertCanvasVersion,
  listCanvasVersions,
} from '../../../services/canvas/canvasVersionRepository.js';
import {
  CanvasDocumentNewerReadError,
  CanvasLiveStateUnavailableError,
  CanvasWriteRefusedError,
} from '../../../services/canvas/canvasWriteErrors.js';
import { blankAltOnPhotoSwap } from '../../../services/canvas/photoAlt.js';
import imagePickerService from '../../../services/image/ImageSelectionService.js';
import { getSharedMediaService } from '../../../services/sharedMediaService.js';
import {
  resolveQuickEditPhoto,
  type QuickEditPhoto,
} from '../../../services/sharepicCreator/quickEditPhoto.js';
import { captureSharepicSample } from '../../../services/sharepicQuality/sharepicQuality.js';
import { toUserFacingMessage } from '../../../utils/errors/index.js';
import { createLogger } from '../../../utils/logger.js';
import { sharepicCapabilitiesView } from '../../canvas/services/buildCanvasSuggestPrompt.js';
import { runCanvasEditDecision } from '../../canvas/services/runCanvasSuggest.js';

import { finishEditTurn } from './editTurnCompletion.js';
import { toJsonbParam } from './jsonbParam.js';
import { bridgeConfirmedAltToCanvas } from './sharepicAltBridge.js';
import { canvasCanFollowVariant } from './sharepicCanvasFollow.js';
import { dropDeadCanvasStamps } from './sharepicCanvasStamps.js';
import { firstSlideText } from './sharepicCreatorVariant.js';
import { elementsInRegion, stateForRegion, withRegionHint } from './sharepicRegionHit.js';
import { isSharepicVariantTool, sharepicVariantCall } from './sharepicToolCalls.js';

import type { SharepicVariant } from './sharepicVariantHelpers.js';
import type { SSEWriter } from './sseHelpers.js';

const log = createLogger('SharepicEdit');

export { isSharepicEditInstruction, namesSharepicTarget } from './sharepicEditHeuristics.js';

interface ThreadCanvasRow {
  variant_id: string;
  canvas_id: string;
  canvas_type: string;
  is_active: boolean;
}

interface VariantHit {
  variant: SharepicVariant & { canvasId?: string; canvasStale?: true };
  messageId: string;
}

async function listThreadCanvases(threadId: string): Promise<ThreadCanvasRow[]> {
  const pg = getPostgresInstance();
  return (await pg.query(
    `SELECT b.variant_id, b.canvas_id, b.canvas_type, b.is_active
     FROM chat_thread_canvases b
     JOIN collaborative_documents d ON d.id = b.canvas_id AND d.deleted_at IS NULL
     WHERE b.thread_id = $1
     ORDER BY b.updated_at DESC`,
    [threadId]
  )) as ThreadCanvasRow[];
}

/**
 * Walk recent assistant messages and find sharepic variants — either the one
 * matching `variantId`, or the variants of the most recent sharepic message.
 */
async function findVariants(
  threadId: string,
  variantId: string | null
): Promise<{ hits: VariantHit[]; latestMessageVariantCount: number }> {
  const pg = getPostgresInstance();
  const rows = (await pg.query(
    `SELECT id, tool_results FROM chat_messages
     WHERE thread_id = $1 AND role = 'assistant' AND tool_results IS NOT NULL
     ORDER BY created_at DESC LIMIT 30`,
    [threadId]
  )) as Array<{ id: string; tool_results: unknown }>;

  const metas = rows.map(
    (row) =>
      (typeof row.tool_results === 'string' ? JSON.parse(row.tool_results) : row.tool_results) as {
        toolCalls?: Array<{ toolName?: string; result?: { variants?: unknown[] } }>;
      } | null
  );
  await dropDeadCanvasStamps(pg, metas);

  const hits: VariantHit[] = [];
  let latestMessageVariantCount = 0;
  for (const [i, row] of rows.entries()) {
    const meta = metas[i];
    const sharepicCall = sharepicVariantCall(meta?.toolCalls);
    const variants = (sharepicCall?.result?.variants ?? []) as Array<
      SharepicVariant & { canvasId?: string; canvasStale?: true }
    >;
    if (variants.length === 0) continue;

    if (latestMessageVariantCount === 0) latestMessageVariantCount = variants.length;
    for (const v of variants) {
      if (variantId == null || v.id === variantId) {
        hits.push({ variant: v, messageId: row.id });
      }
    }
    if (variantId != null && hits.length > 0) break;
    if (variantId == null && hits.length > 0) break;
  }
  return { hits, latestMessageVariantCount };
}

/** Stamp `canvasId` onto the persisted variant so thread reloads see it. */
async function attachCanvasIdToMessage(
  messageId: string,
  variantId: string,
  canvasId: string
): Promise<void> {
  await updatePersistedVariant(messageId, variantId, (v) => {
    v.canvasId = canvasId;
  });
}

/** Rewrites one persisted variant of a message in place. */
async function updatePersistedVariant(
  messageId: string,
  variantId: string,
  mutate: (variant: { canvasId?: string; canvasStale?: true }) => void
): Promise<void> {
  const pg = getPostgresInstance();
  const rows = (await pg.query(`SELECT tool_results FROM chat_messages WHERE id = $1`, [
    messageId,
  ])) as Array<{ tool_results: unknown }>;
  const raw = rows[0]?.tool_results;
  if (!raw) return;
  const meta = (typeof raw === 'string' ? JSON.parse(raw) : raw) as {
    toolCalls?: Array<{ toolName?: string; result?: { variants?: Array<{ id?: string }> } }>;
  };
  let changed = false;
  for (const tc of meta.toolCalls ?? []) {
    if (!isSharepicVariantTool(tc?.toolName)) continue;
    for (const v of tc.result?.variants ?? []) {
      if (v?.id === variantId) {
        mutate(v as { canvasId?: string; canvasStale?: true });
        changed = true;
      }
    }
  }
  if (changed) {
    await pg.query(`UPDATE chat_messages SET tool_results = $2 WHERE id = $1`, [
      messageId,
      toJsonbParam(meta),
    ]);
  }
}

/**
 * Keeps the alt text the person confirmed for one image of a variant on the
 * persisted variant (`confirmedAlts`, key `<version>:<slide>`), next to the
 * spec it describes, so reloads and shared threads render it (#6269), and
 * hands it to the variant's canvas as the photo's description (#6405).
 */
export async function saveConfirmedAltText(
  threadId: string,
  variantId: string,
  at: { version: number; slide: number; text: string },
  userId: string
): Promise<'saved' | 'not_found'> {
  const hit = (await findVariants(threadId, variantId)).hits[0];
  if (!hit) return 'not_found';
  const pg = getPostgresInstance();
  const rows = (await pg.query(`SELECT tool_results FROM chat_messages WHERE id = $1`, [
    hit.messageId,
  ])) as Array<{ tool_results: unknown }>;
  const raw = rows[0]?.tool_results;
  if (!raw) return 'not_found';
  const meta = (typeof raw === 'string' ? JSON.parse(raw) : raw) as {
    toolCalls?: Array<{ toolName?: string; result?: { variants?: SharepicVariant[] } }>;
  };
  let changed = false;
  for (const tc of meta.toolCalls ?? []) {
    if (!isSharepicVariantTool(tc?.toolName)) continue;
    for (const v of tc.result?.variants ?? []) {
      if (v?.id !== variantId) continue;
      v.confirmedAlts = { ...v.confirmedAlts, [`${Math.max(at.version, 1)}:${at.slide}`]: at.text };
      changed = true;
    }
  }
  if (!changed) return 'not_found';
  await pg.query(`UPDATE chat_messages SET tool_results = $2 WHERE id = $1`, [
    hit.messageId,
    toJsonbParam(meta),
  ]);
  const canvasId = hit.variant.canvasId ?? (await findBoundCanvas(threadId, variantId));
  if (canvasId) {
    // The text is saved on the variant either way; the canvas only gets it while it still
    // shows the image it was confirmed for.
    try {
      const outcome = await bridgeConfirmedAltToCanvas({
        canvasId,
        canvasType: hit.variant.canvasType,
        userId,
        ...at,
      });
      log.info(`[SharepicAlt] ${variantId} v${at.version}:${at.slide} → ${canvasId}: ${outcome}`);
    } catch (err) {
      log.warn(`[SharepicAlt] Writing the alt text to ${canvasId} failed: ${err}`);
    }
  }
  return 'saved';
}

export type ReviewedSpecOutcome = 'saved' | 'not_found' | 'minted' | 'design_changed';

/**
 * The vision review's correction of a chat creator sharepic, made in the
 * browser after the turn (the server cannot render). It replaces the spec of
 * the persisted variant, so reloads, the studio and the next chat edit see the
 * corrected sharepic. Once the variant is a canvas, the canvas is the truth
 * and the correction is refused. The design (locale, brand) decides the
 * variant's canvas type and stays.
 *
 * `quick` is the panel's quick edit, which lands here too: its photo credits
 * go along. A variant that already is a canvas keeps it when it `follows` (the
 * editor changed nothing on it, `canvasCanFollowVariant`): the variant is marked
 * `canvasStale` and the next save from the browser rewrites that canvas
 * (`catchUpStaleCanvas`), so the Mediathek holds one design per sharepic (#6572).
 * Otherwise it is let go of — the same thing a chat revision of such a sharepic
 * does (`editorChangesDropped`), the canvas stays in the Mediathek but no longer
 * follows the variant.
 */
export async function saveReviewedCreatorSpec(
  threadId: string,
  variantId: string,
  spec: SharepicSpec,
  quick?: {
    attributions: SharepicChatProps['attributions'];
    /** The variant's canvas (stamped or bound), and whether it follows the edit. */
    canvas: { id: string; follows: boolean } | null;
  }
): Promise<ReviewedSpecOutcome> {
  const hit = (await findVariants(threadId, variantId)).hits[0];
  if (!hit) return 'not_found';
  if (hit.variant.canvasId && !quick) return 'minted';
  const dropCanvas = quick?.canvas != null && !quick.canvas.follows;
  const prior = parseSharepicChatProps(hit.variant.initialProps)?.creatorSpec;
  if (!prior) return 'not_found';
  if (prior.locale !== spec.locale || prior.brand !== spec.brand) return 'design_changed';

  const pg = getPostgresInstance();
  const rows = (await pg.query(`SELECT tool_results FROM chat_messages WHERE id = $1`, [
    hit.messageId,
  ])) as Array<{ tool_results: unknown }>;
  const raw = rows[0]?.tool_results;
  if (!raw) return 'not_found';
  const meta = (typeof raw === 'string' ? JSON.parse(raw) : raw) as {
    toolCalls?: Array<{ toolName?: string; result?: { variants?: SharepicVariant[] } }>;
  };
  let changed = false;
  for (const tc of meta.toolCalls ?? []) {
    if (!isSharepicVariantTool(tc?.toolName)) continue;
    for (const v of tc.result?.variants ?? []) {
      if (v?.id !== variantId) continue;
      const next: Record<string, unknown> = { ...v.initialProps, creatorSpec: spec };
      if (quick) {
        next.attributions = quick.attributions;
        // The edited spec is the base now; a tweak choice made for the old one no longer fits.
        delete next.creatorBase;
        delete next.creatorTweaks;
        const bound = v as { canvasId?: string; canvasStale?: true };
        if (quick.canvas?.follows) {
          bound.canvasStale = true;
        } else if (dropCanvas) {
          next.editorChangesDropped = true;
          delete bound.canvasId;
        }
      }
      v.initialProps = next;
      // A replaced spec is another image: the alt texts confirmed for the old one no longer describe it.
      delete v.confirmedAlts;
      // Same page split as `toCreatorVariant`.
      if (spec.slides.length > 1) v.pages = spec.slides.map((_, slide) => ({ ...next, slide }));
      else delete v.pages;
      const altText = firstSlideText(spec);
      if (altText) v.altText = altText;
      changed = true;
    }
  }
  if (!changed) return 'not_found';
  // One unit: a variant must never keep its canvas binding after its spec was replaced, or vice versa.
  await pg.transaction(async (client) => {
    await client.query(`UPDATE chat_messages SET tool_results = $2 WHERE id = $1`, [
      hit.messageId,
      toJsonbParam(meta),
    ]);
    if (dropCanvas) {
      // "Im Studio öffnen" mints from the saved spec again instead of finding the old canvas.
      await client.query(
        `DELETE FROM chat_thread_canvases WHERE thread_id = $1 AND variant_id = $2`,
        [threadId, variantId]
      );
    }
  });
  return 'saved';
}

export type CreatorQuickEditOutcome =
  | {
      ok: true;
      creatorSpec: SharepicSpec;
      attributions: SharepicChatProps['attributions'];
      editorChangesDropped: boolean;
      followingCanvasId: string | null;
    }
  | { ok: false; reason: 'not_found' }
  | { ok: false; reason: 'unprocessable'; message: string };

const PROBE_PHOTO = 'probe-unsplash.jpg';
const QUICK_EDIT_NO_FIT = 'Diese Änderung passt nicht zu diesem Sharepic.';

/**
 * The panel's quick edit of a chat creator sharepic. No model: the typed texts
 * are put into the persisted spec, a background query resolves to a stock photo
 * through the creator's own sources, and the result must pass the spec schema
 * before it is saved the way a reviewed spec is.
 */
export async function applyCreatorQuickEdit(
  threadId: string,
  variantId: string,
  userId: string,
  body: SharepicQuickEditBody,
  resolvePhoto: (
    query: string,
    current: string | null
  ) => Promise<QuickEditPhoto | null> = resolveQuickEditPhoto
): Promise<CreatorQuickEditOutcome> {
  const hit = (await findVariants(threadId, variantId)).hits[0];
  const props = hit ? parseSharepicChatProps(hit.variant.initialProps) : null;
  if (!hit || !props) return { ok: false, reason: 'not_found' };

  const slide = body.slide ?? 0;
  let spec: SharepicSpec | null = props.creatorSpec;
  const attributions = [...props.attributions];
  const unprocessable = (message: string): CreatorQuickEditOutcome => ({
    ok: false,
    reason: 'unprocessable',
    message,
  });

  if (body.texts) {
    spec = applySharepicTextEdits(spec, slide, body.texts);
    if (!spec) return unprocessable(QUICK_EDIT_NO_FIT);
  }
  if (body.background) {
    const notSwappable = 'Der Hintergrund dieses Sharepics lässt sich nicht tauschen.';
    // Probe first: a download is only tracked for a photo that ends up saved.
    if (!applySharepicBackground(spec, slide, PROBE_PHOTO)) return unprocessable(notSwappable);
    const ground = spec.slides[slide]?.background;
    const photo = await resolvePhoto(
      body.background.query,
      ground && ground.kind !== 'farbe' ? ground.filename : null
    );
    if (!photo) return unprocessable('Kein passendes Hintergrundbild gefunden.');
    spec = applySharepicBackground(spec, slide, photo.filename);
    if (!spec) return unprocessable(notSwappable);
    while (attributions.length <= slide) attributions.push(null);
    attributions[slide] = photo.attribution;
  }

  if (body.size) {
    // Set, not drafted — the same move as `edit_sharepic.groesse` (#6220).
    if (sharepicSizeLabel(spec.format) === body.size) {
      return unprocessable(`Das Sharepic hat schon die Größe ${body.size}.`);
    }
    spec = { ...spec, format: sharepicFormatForSize(body.size) };
  }

  // The save after the turn binds the canvas without stamping it on the variant: the binding counts.
  const canvasId = hit.variant.canvasId ?? (await findBoundCanvas(threadId, variantId));
  const canvas = canvasId
    ? { id: canvasId, follows: await canvasCanFollowVariant(canvasId, userId) }
    : null;
  const outcome = await saveReviewedCreatorSpec(threadId, variantId, spec, {
    attributions,
    canvas,
  });
  if (outcome === 'not_found') return { ok: false, reason: 'not_found' };
  if (outcome !== 'saved') return unprocessable(QUICK_EDIT_NO_FIT);
  return {
    ok: true,
    creatorSpec: spec,
    attributions,
    editorChangesDropped: canvas !== null && !canvas.follows,
    followingCanvasId: canvas?.follows ? canvas.id : null,
  };
}

async function setActiveThreadCanvas(threadId: string, variantId: string): Promise<void> {
  const pg = getPostgresInstance();
  await pg.query(
    `UPDATE chat_thread_canvases
     SET is_active = (variant_id = $2), updated_at = CURRENT_TIMESTAMP
     WHERE thread_id = $1`,
    [threadId, variantId]
  );
}

function deriveCanvasTitle(canvasType: string, props: Record<string, unknown>): string {
  const s = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
  const text = s(props.line1) || s(props.quote) || s(props.header) || s(props.headline) || '';
  const base = text.length > 60 ? `${text.slice(0, 57)}…` : text;
  return base || 'Sharepic aus dem Chat';
}

export interface ResolvedTarget {
  variantId: string;
  canvasId: string | null;
  canvasType: string;
  /** Props of the original variant; mint seed when canvasId is null. */
  initialProps: Record<string, unknown>;
  /** Message holding the variant (for canvasId stamping at mint). */
  messageId: string | null;
}

/** Several variants, nothing picked. `labels` in thumbnail order. */
export interface AmbiguousTarget {
  ambiguous: true;
  labels: string[];
}

const ORDINALS = ['erste', 'zweite', 'dritte', 'vierte'] as const;

/** "Variante 3", "3. Variante", "die dritte Variante". */
const VARIANT_POSITION_RE =
  /(?<!\p{L})(?:variante\s*(\d)|(\d)\.\s*variante|(erste|zweite|dritte|vierte)n?\s+variante)(?!\p{L})/iu;

export interface VariantReference {
  /** 0-based, thumbnail order; may be out of range. */
  index: number;
  /** Named AS a variant ("Variante 3", "die Info-Variante"). A bare label ("das
   *  Zitat") is also ordinary content in an edit instruction, so it only breaks a tie. */
  explicit: boolean;
}

/** Cheap pre-check so an instruction that names no variant never reads the
 *  message table when an active row would answer. */
const ANY_LABEL_RE = new RegExp(
  `(?<!\\p{L})(?:${[...new Set(Object.values(CANVAS_TEMPLATE_FIELDS).map((f) => f.label))]
    .filter((label) => label !== 'Sharepic')
    .map(escapeRegExp)
    .join('|')})(?!\\p{L})`,
  'iu'
);
const mayNameVariant = (instruction: string): boolean =>
  VARIANT_POSITION_RE.test(instruction) || ANY_LABEL_RE.test(instruction);

const single = (indices: readonly number[]): number | null =>
  indices.length === 1 ? (indices[0] ?? null) : null;

/**
 * The variant the instruction names, or null. `canvasTypes` in thumbnail order —
 * that order IS the number the person typed. "Sharepic" (the `simple` label)
 * never counts: it names the artifact.
 */
export function parseVariantReference(
  instruction: string,
  canvasTypes: readonly string[]
): VariantReference | null {
  const m = VARIANT_POSITION_RE.exec(instruction);
  if (m) {
    const ordinal = m[3]?.toLowerCase() as (typeof ORDINALS)[number] | undefined;
    const index = ordinal ? ORDINALS.indexOf(ordinal) : Number(m[1] ?? m[2]) - 1;
    return { index, explicit: true };
  }
  const labels = canvasTypes.map((t) => getSharepicVariantLabel(t));
  const matching = (pattern: (label: string) => string): number[] =>
    labels.flatMap((label, i) =>
      label &&
      label.toLowerCase() !== 'sharepic' &&
      new RegExp(`(?<!\\p{L})(?:${pattern(escapeRegExp(label))})(?!\\p{L})`, 'iu').test(instruction)
        ? [i]
        : []
    );
  const compound = single(matching((l) => `${l}[\\s-]*variante|variante[\\s„"]*${l}`));
  if (compound != null) return { index: compound, explicit: true };
  const bare = single(matching((l) => l));
  return bare != null ? { index: bare, explicit: false } : null;
}

function ambiguousFrom(hits: readonly VariantHit[]): AmbiguousTarget {
  return {
    ambiguous: true,
    labels: hits.map((h) => getSharepicVariantLabel(h.variant.canvasType)),
  };
}

function fromRow(row: ThreadCanvasRow): ResolvedTarget {
  return {
    variantId: row.variant_id,
    canvasId: row.canvas_id,
    canvasType: row.canvas_type,
    initialProps: {},
    messageId: null,
  };
}

function fromHit(hit: VariantHit, rows: readonly ThreadCanvasRow[]): ResolvedTarget {
  const bound = rows.find((r) => r.variant_id === hit.variant.id);
  return {
    variantId: hit.variant.id,
    canvasId: bound?.canvas_id ?? hit.variant.canvasId ?? null,
    canvasType: hit.variant.canvasType,
    initialProps: hit.variant.initialProps ?? {},
    messageId: hit.messageId,
  };
}

/**
 * Decide which variant the instruction targets:
 * explicit selection → the variant the TEXT names → active/known canvas row →
 * sole variant of the last sharepic message. Returns an `AmbiguousTarget`
 * when several variants exist and nothing picks one, null when the thread has
 * no sharepic at all. An explicit "Variante N" outranks the active row (it
 * remembers the last edit, the text says what is wanted now); a bare label
 * only breaks a tie.
 */
export async function resolveTarget(
  threadId: string,
  currentSharepic: {
    variantId: string;
    canvasId?: string | null | undefined;
    canvasType: string;
  } | null,
  instruction: string | null = null
): Promise<ResolvedTarget | AmbiguousTarget | null> {
  const rows = await listThreadCanvases(threadId);

  if (currentSharepic) {
    const row = rows.find((r) => r.variant_id === currentSharepic.variantId);
    if (row) return fromRow(row);
    const { hits } = await findVariants(threadId, currentSharepic.variantId);
    const hit = hits[0];
    return hit ? fromHit(hit, rows) : null;
  }

  const active = rows.find((r) => r.is_active) ?? rows[0];
  const named = instruction != null && mayNameVariant(instruction);
  if (active && !named) return fromRow(active);

  const { hits, latestMessageVariantCount } = await findVariants(threadId, null);
  const ref =
    instruction && named && hits.length > 0
      ? parseVariantReference(
          instruction,
          hits.map((h) => h.variant.canvasType)
        )
      : null;
  if (ref && (ref.explicit || !active)) {
    const hit = hits[ref.index];
    if (hit) return fromHit(hit, rows);
    if (hits.length > 1) return ambiguousFrom(hits);
  }

  if (active) return fromRow(active);
  const first = hits[0];
  if (!first) return null;
  if (latestMessageVariantCount > 1) return ambiguousFrom(hits);
  return fromHit(first, rows);
}

/**
 * Does this thread hold ANY sharepic that could be edited?
 *
 * Deliberately the SAME evidence `resolveTarget` uses (canvas rows + the last 30
 * assistant messages), so the router's precondition and the handler's target
 * resolution can never disagree. They used to: the router asked
 * `getLastSharepicVariant`, which reads only the single most recent assistant
 * message, so one intervening reply made an existing sharepic invisible.
 * An `AmbiguousTarget` counts as existing — several variants is still a target.
 */
export async function threadHasSharepic(threadId: string): Promise<boolean> {
  try {
    return (await resolveTarget(threadId, null)) !== null;
  } catch {
    // A DB blip must not be read as "no sharepic here" — that answer would
    // license a fresh creation. Assume a target exists and let the handler,
    // which resolves properly, decline.
    return true;
  }
}

/**
 * Live canvas bound to (thread, variant), or null. A trashed canvas keeps its
 * row (and so its binding) for 30 days; handing it out sent „Im Studio öffnen"
 * to a document Hocuspocus refuses, so it counts as unbound and gets re-minted.
 */
async function findBoundCanvas(threadId: string, variantId: string): Promise<string | null> {
  const pg = getPostgresInstance();
  const rows = (await pg.query(
    `SELECT b.canvas_id FROM chat_thread_canvases b
       JOIN collaborative_documents d ON d.id = b.canvas_id AND d.deleted_at IS NULL
      WHERE b.thread_id = $1 AND b.variant_id = $2`,
    [threadId, variantId]
  )) as Array<{ canvas_id: string }>;
  return rows[0]?.canvas_id ?? null;
}

/** Upsert the (thread, variant) → canvas binding. */
async function bindThreadCanvas(
  threadId: string,
  variantId: string,
  canvasId: string,
  canvasType: string
): Promise<void> {
  const pg = getPostgresInstance();
  await pg.query(
    `INSERT INTO chat_thread_canvases (thread_id, variant_id, canvas_id, canvas_type, is_active)
     VALUES ($1, $2, $3, $4, TRUE)
     ON CONFLICT (thread_id, variant_id) DO UPDATE SET updated_at = CURRENT_TIMESTAMP`,
    [threadId, variantId, canvasId, canvasType]
  );
}

/** Point the (thread, variant) binding at another canvas (re-mint in the edit flow). */
async function rebindThreadCanvas(
  threadId: string,
  variantId: string,
  canvasId: string,
  canvasType: string
): Promise<void> {
  const pg = getPostgresInstance();
  await pg.query(
    `INSERT INTO chat_thread_canvases (thread_id, variant_id, canvas_id, canvas_type, is_active)
     VALUES ($1, $2, $3, $4, TRUE)
     ON CONFLICT (thread_id, variant_id) DO UPDATE
       SET canvas_id = EXCLUDED.canvas_id, canvas_type = EXCLUDED.canvas_type,
           updated_at = CURRENT_TIMESTAMP`,
    [threadId, variantId, canvasId, canvasType]
  );
}

/** Create a canvas for `userId`, Yjs-seeded from `{...defaultState, ...initialProps}`. */
export async function createSeededCanvas(args: {
  userId: string;
  canvasType: string;
  initialProps: Record<string, unknown>;
  format: string | null;
  title: string | null;
  /** The first version's note in the history. */
  summary?: string;
}): Promise<string> {
  const { userId, canvasType, initialProps } = args;
  const descriptor = getSharepicTemplateDescriptor(canvasType);
  const initialState = { ...(descriptor?.defaultState ?? {}), ...initialProps };
  const canvas = await createCanvas(userId, {
    title: args.title ?? deriveCanvasTitle(canvasType, initialProps),
    template_type: canvasType,
    initial_state: initialState,
    ...(args.format
      ? {
          format: args.format,
          page_count: Array.isArray(initialProps.pages) ? initialProps.pages.length : 1,
        }
      : {}),
  });
  // Authoritative server-side Yjs seed (full state + pagesSeeded watermark).
  await seedCanvasPages(canvas.id, canvasType, initialState);
  await insertCanvasVersion({
    canvasId: canvas.id,
    state: initialState,
    summary: args.summary ?? 'Aus dem Chat erstellt',
    origin: 'mint',
    userId,
  });
  return canvas.id;
}

const isComposedPage = (p: unknown): p is { id?: unknown; configId: string; state: object } =>
  !!p &&
  typeof p === 'object' &&
  typeof (p as { configId?: unknown }).configId === 'string' &&
  !!(p as { state?: unknown }).state &&
  typeof (p as { state?: unknown }).state === 'object';

/**
 * A quick edit kept the variant's canvas but cannot rewrite it: the server
 * cannot compose a creator sharepic. The browser's next save of the variant
 * hands in the composed pages, and they replace the canvas's pages, size and
 * all, as one more version (#6572). If the editor changed the canvas in the
 * meantime, its work stays: the canvas is left as it is.
 */
export async function catchUpStaleCanvas(args: {
  threadId: string;
  variantId: string;
  canvasId: string;
  userId: string;
  initialProps: Record<string, unknown>;
  format: string | null;
}): Promise<void> {
  const { canvasId, userId, initialProps, format } = args;
  const hit = (await findVariants(args.threadId, args.variantId)).hits[0];
  if (!hit?.variant.canvasStale) return;
  const composed = initialProps.pages;
  if (!Array.isArray(composed) || composed.length === 0 || !composed.every(isComposedPage)) return;
  const pages: CanvasPageDef[] = composed.map((p, i) => ({
    ...(p as CanvasPageDef),
    id: typeof p.id === 'string' ? p.id : `seed-${i}`,
  }));

  if (format && (await formatChangeCrossesCategory(canvasId, format))) {
    log.warn(`[SharepicFollow] ${canvasId} cannot take format ${format}; left as it is`);
  } else if (await canvasCanFollowVariant(canvasId, userId)) {
    await applyDeckChanges(canvasId, {
      seedPages: pages,
      replacePages: pages,
      newPages: pages,
      ...(format && { format }),
    });
    if (format) await updateCanvas(canvasId, userId, { format });
    await insertCanvasVersion({
      canvasId,
      state: { ...initialProps, pages },
      summary: 'Im Chat geändert',
      origin: 'chat-edit',
      userId,
    });
    log.info(`[SharepicFollow] ${canvasId} follows variant ${args.variantId}`);
  } else {
    log.info(`[SharepicFollow] ${canvasId} was edited meanwhile; left as it is`);
  }
  await updatePersistedVariant(hit.messageId, args.variantId, (v) => {
    delete v.canvasStale;
  });
}

export interface MintVariantResult {
  canvasId: string;
  /** true only when this call created the canvas (SSE / logging cue). */
  minted: boolean;
}

/**
 * The single mint path shared by the chat-edit flow (`ensureMintedCanvas`) and
 * the studio-open endpoint (`POST /api/canvas/from-variant`). Idempotent on the
 * `chat_thread_canvases (thread_id, variant_id)` binding, so both entry points
 * converge on ONE canvas per variant and can never diverge. A newly created
 * canvas is authoritatively Yjs-seeded from `{...defaultState, ...initialProps}`
 * (lossless, race-free) BEFORE any studio tab opens.
 *
 * Only a variant the thread actually holds is bound. A made-up id would
 * otherwise become the thread's active canvas and catch the next chat edit;
 * such a call (and every `bindToThread: false` call) still gets a canvas of
 * its own, it just leaves the thread alone.
 */
export async function mintCanvasForVariant(args: {
  userId: string;
  threadId: string;
  variantId: string;
  canvasType: string;
  initialProps: Record<string, unknown>;
  /** Message holding the variant, for canvasId stamping; null in the endpoint. */
  messageId: string | null;
  /** Pre-resolved canvasId (decks minted at generation); null to look it up. */
  existingCanvasId: string | null;
  /** Composed freeform pages carry their format; null keeps the repository default. */
  format: string | null;
  /** Client-derived title (creator headline); null derives it from the props. */
  title: string | null;
  /**
   * false when the caller may only read the thread: a canvas of their own,
   * without reusing the thread's canvas, binding or switching the active one.
   */
  bindToThread: boolean;
}): Promise<MintVariantResult> {
  const { userId, threadId, variantId, canvasType, initialProps, messageId } = args;

  if (args.bindToThread) {
    const existing = args.existingCanvasId ?? (await findBoundCanvas(threadId, variantId));
    if (existing) {
      await bindThreadCanvas(threadId, variantId, existing, canvasType);
      await setActiveThreadCanvas(threadId, variantId);
      return { canvasId: existing, minted: false };
    }
  }

  const hit = args.bindToThread ? (await findVariants(threadId, variantId)).hits[0] : undefined;
  const bind = hit !== undefined;
  const canvasId = await createSeededCanvas({
    userId,
    canvasType,
    initialProps,
    format: args.format,
    title: args.title,
  });
  if (!bind) {
    log.info(`[SharepicMint] Minted unbound canvas ${canvasId} for variant ${variantId}`);
    return { canvasId, minted: true };
  }
  // Rebind, not bind: a binding to a trashed canvas may still exist and must move.
  await rebindThreadCanvas(threadId, variantId, canvasId, canvasType);
  if (messageId) {
    await attachCanvasIdToMessage(messageId, variantId, canvasId);
  }
  await setActiveThreadCanvas(threadId, variantId);
  log.info(`[SharepicMint] Minted canvas ${canvasId} for variant ${variantId}`);
  // Not awaited: the person waits for the canvas, not for the consent and face checks.
  void captureSharepicSample({ userId, threadId, canvasId, variant: hit.variant });
  return { canvasId, minted: true };
}

/**
 * Lazy mint from the chat-edit flow: first edit turns the variant into a real
 * canvas document. Delegates to the shared `mintCanvasForVariant` and emits the
 * `sharepic_minted` SSE on a fresh mint.
 */
export async function ensureMintedCanvas(args: {
  target: ResolvedTarget;
  threadId: string;
  userId: string;
  sse: SSEWriter;
}): Promise<string> {
  const { target, threadId, userId, sse } = args;
  const { canvasId, minted } = await mintCanvasForVariant({
    userId,
    threadId,
    variantId: target.variantId,
    canvasType: target.canvasType,
    initialProps: target.initialProps,
    messageId: target.messageId,
    existingCanvasId: target.canvasId,
    format: null,
    title: null,
    bindToThread: true,
  });
  if (minted) {
    sse.send('sharepic_minted', { variantId: target.variantId, canvasId });
    return canvasId;
  }
  // The thread's canvas need not be this user's: another writer of the thread
  // may have opened the variant in the studio, and bindings written before
  // from-variant checked thread access can point at anyone's canvas. The edit
  // reads and patches through the internal Yjs API, past the canvas ACL — so
  // a canvas the user may not write is never used; they get their own.
  if ((await checkCanvasWriteAccess(canvasId, userId)).kind === 'ok') return canvasId;

  const hit = (await findVariants(threadId, target.variantId)).hits[0];
  if (!hit) {
    throw new Error(`Sharepic variant ${target.variantId} not found for re-mint`);
  }
  const reminted = await createSeededCanvas({
    userId,
    canvasType: target.canvasType,
    initialProps: hit.variant.initialProps ?? {},
    format: null,
    title: null,
  });
  await rebindThreadCanvas(threadId, target.variantId, reminted, target.canvasType);
  await attachCanvasIdToMessage(hit.messageId, target.variantId, reminted);
  await setActiveThreadCanvas(threadId, target.variantId);
  log.warn(
    `[SharepicMint] Canvas ${canvasId} not writable by the editing user — re-minted ${reminted} for variant ${target.variantId}`
  );
  sse.send('sharepic_minted', { variantId: target.variantId, canvasId: reminted });
  return reminted;
}

export type ApplySharepicOpsOutcome =
  | {
      ok: true;
      version: number;
      newState: Record<string, unknown>;
      appliedKinds: string[];
      rejected: Array<{ kind: string; reason: string }>;
    }
  | { ok: false; reason: string; rejected: Array<{ kind: string; reason: string }> };

/**
 * Correct the reply when only PART of the edit landed.
 *
 * `reply` is written by the edit LLM from the ops it PROPOSED, before the
 * descriptor validated them — so it describes the full instruction either way.
 * The all-rejected case already gets its own text (`!outcome.ok` below); the
 * partial one did not, and that is the whole gap: on 11.08.2026 the
 * `dreizeilen-overlay-at` template rejected `set-background-color`, `set-text`
 * applied, and the chat reported both. The ops layer already knows — it returns
 * `rejected` on the success path too. Only nobody read it.
 */
export function appendRejectedOpsNote(
  reply: string,
  rejected: ReadonlyArray<{ kind: string; reason: string }>
): string {
  if (rejected.length === 0) return reply;
  const reasons = [...new Set(rejected.map((r) => r.reason))].join(' ');
  return `${reply}\n\nNicht übernommen: ${reasons} ` + 'Im Studio lässt sich das direkt anpassen.';
}

const NO_BACKGROUND_IMAGE_REASON = 'Kein passendes Hintergrundbild gefunden';
const STOCK_BACKGROUND_SOURCE = 'canvas-editor';

/**
 * A background the AI picked goes into the person's Mediathek, so it shows
 * under Uploads and stays pickable after a colour or another photo replaced
 * it. `canvas-editor` like the editor's own Unsplash picks: a substep of
 * editing, never refused for a full library — and a stock photo picked again
 * reuses its entry instead of taking another slot. The originals are up to
 * 7.5 MB; the canvas never draws more than 2160px. Falls back to the shared
 * stock URL when the upload fails.
 */
async function saveStockImageToLibrary(
  userId: string,
  image: { filename: string; alt_text?: string }
): Promise<string> {
  const stockUrl = `/api/image-picker/stock-image/${encodeURIComponent(image.filename)}`;
  try {
    const media = getSharedMediaService();
    const existing = await media.findLibraryShareToken(
      userId,
      image.filename,
      STOCK_BACKGROUND_SOURCE
    );
    if (existing) return `/api/share/${existing}/download`;
    const fileBuffer = await sharp(imagePickerService.stockImagePath(image.filename))
      .rotate()
      .resize({ width: 2160, height: 2160, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 88 })
      .toBuffer();
    const share = await media.uploadMediaFile(userId, {
      fileBuffer,
      originalFilename: image.filename,
      mimeType: 'image/jpeg',
      title: 'Sharepic-Hintergrund (KI-Auswahl)',
      altText: image.alt_text?.slice(0, 300),
      uploadSource: STOCK_BACKGROUND_SOURCE,
    });
    return `/api/share/${share.shareToken}/download`;
  } catch (err) {
    log.warn(`[SharepicEdit] Saving background to Mediathek failed: ${err}`);
    return stockUrl;
  }
}

/**
 * Core of an edit: validate ops against the descriptor, resolve stock-image
 * queries, apply the patch (live-broadcasts into open studio tabs), snapshot
 * a version and emit `sharepic_updated`. Shared by the single-call edit path
 * and the agentic tool loop.
 */
export async function applySharepicOpsToCanvas(args: {
  canvasId: string;
  variantId: string;
  canvasType: string;
  descriptor: SharepicTemplateDescriptor;
  state: Record<string, unknown>;
  operations: CanvasAiOperation[];
  summary: string;
  userId: string;
  sse: SSEWriter;
  req?: unknown;
}): Promise<ApplySharepicOpsOutcome> {
  const { canvasId, variantId, canvasType, descriptor, state, operations, summary, userId, sse } =
    args;

  const opsResult = sharepicOpsToStatePatch(descriptor, operations, state);
  const rejected = opsResult.rejected.map((r) => ({ kind: r.op.kind, reason: r.reason }));
  let appliedKinds = opsResult.applied.map((o) => o.kind);

  // Resolve stock-photo queries server-side (dreizeilen background).
  if (opsResult.imageQueries.length > 0 && descriptor.backgroundImage) {
    try {
      const selection = await imagePickerService.selectBestImage(opsResult.imageQueries[0], {
        sharepicType: descriptor.id,
      });
      opsResult.patch[descriptor.backgroundImage.stateKey] = await saveStockImageToLibrary(
        userId,
        selection.selectedImage
      );
      opsResult.patch.hasBackgroundImage = true;
    } catch (err) {
      log.warn(`[SharepicEdit] Image selection failed: ${err}`);
      // The op validated but wrote nothing — report it as not applied so the
      // reply cannot describe a background that never changed (#3290).
      rejected.push({ kind: 'set-background-image', reason: NO_BACKGROUND_IMAGE_REASON });
      appliedKinds = appliedKinds.filter((k) => k !== 'set-background-image');
    }
  }

  if (rejected.length > 0) {
    log.warn(
      `[SharepicEdit] Rejected ops: ${rejected.map((r) => `${r.kind}: ${r.reason}`).join(' | ')}`
    );
  }

  if (Object.keys(opsResult.patch).length === 0) {
    return {
      ok: false,
      reason: rejected[0]?.reason ?? 'Keine anwendbare Änderung',
      rejected,
    };
  }

  // The editor takes this write as remote state and keeps its alt text, so a new photo
  // must not inherit the description of the old one (`photoAlt.ts`).
  const patch = blankAltOnPhotoSwap(state, opsResult.patch);
  const newState = { ...state, ...patch };
  await applyCanvasStatePatch(canvasId, patch, {
    seedState: newState,
    // The patch was computed from `state`, read seconds ago: let the server keep what a studio
    // tab changed since.
    base: baseForPatch(state, patch),
  });
  const version = await insertCanvasVersion({
    canvasId,
    state: newState,
    summary,
    origin: 'chat-edit',
    userId,
  });

  sse.send('sharepic_updated', {
    variantId,
    canvasId,
    version,
    canvasType,
    state: newState,
    summary,
  });

  log.info(
    `[SharepicEdit] Applied v${version} on ${canvasId} (${operations.length} op(s): ${operations
      .map((o) => o.kind)
      .join(', ')})`
  );

  return {
    ok: true,
    version,
    newState,
    appliedKinds,
    rejected,
  };
}

export interface HandleSharepicEditArgs {
  sse: SSEWriter;
  req: unknown;
  threadId: string;
  userId: string;
  instruction: string;
  currentSharepic: {
    variantId: string;
    canvasId?: string | null | undefined;
    canvasType: string;
    region?: SharepicRegion | null | undefined;
  } | null;
  startTime: number;
  classificationTimeMs?: number;
}

/** Stream a fixed reply, persist it, and close the turn. */
async function finishWithText(
  args: HandleSharepicEditArgs,
  text: string,
  toolCalls?: Record<string, unknown>[]
): Promise<void> {
  await finishEditTurn({
    sse: args.sse,
    threadId: args.threadId,
    text,
    intent: 'sharepic_edit',
    persistLabel: 'sharepicEdit:persist',
    logPrefix: '[SharepicEdit]',
    startTime: args.startTime,
    ...(args.classificationTimeMs != null && { classificationTimeMs: args.classificationTimeMs }),
    ...(toolCalls ? { toolCalls } : {}),
  });
}

/**
 * Run a full sharepic edit turn. Returns true when the turn was handled
 * (stream closed) — the router then returns without running stages 2–4.
 */
export async function handleSharepicEdit(args: HandleSharepicEditArgs): Promise<boolean> {
  const { sse, req, threadId, userId, instruction, currentSharepic } = args;

  try {
    const target = await resolveTarget(threadId, currentSharepic, instruction);
    if (!target) return false;

    if ('ambiguous' in target) {
      const options = target.labels.map((label, i) => `${i + 1} ${label}`).join(', ');
      await finishWithText(
        args,
        `Welche Variante soll ich bearbeiten? Hier gibt es ${options}. ` +
          'Schreib mir zum Beispiel „Variante 2: <deine Änderung>" — oder öffne die ' +
          'gewünschte Karte mit „Bearbeiten" und schick mir die Änderung noch einmal.'
      );
      return true;
    }

    const descriptor = getSharepicTemplateDescriptor(target.canvasType);
    if (!descriptor) {
      log.info(`[SharepicEdit] No descriptor for canvasType=${target.canvasType} — falling back`);
      return false;
    }

    if (descriptor.deck) {
      // Deck NL-editing runs only on the agentic tool-loop path (v1). The
      // single tool-forced call has no slide targeting — point at the Studio.
      await finishWithText(
        args,
        'Folien-Karusselle kann ich hier gerade nicht direkt bearbeiten. ' +
          'Öffne das Karussell im Studio, um einzelne Folien anzupassen.'
      );
      return true;
    }

    sse.send('progress_step', {
      stepId: `sharepic_edit_${Date.now()}`,
      toolName: 'sharepic_edit',
      title: 'Wende Änderung an…',
      status: 'in_progress',
    });

    const canvasId = await ensureMintedCanvas({ target, threadId, userId, sse });

    // Fresh state every turn — picks up studio edits made in between.
    const current = await getCurrentCanvasState(canvasId);
    const state = { ...descriptor.defaultState, ...target.initialProps, ...current.state };

    const recentEditSummaries = (await listCanvasVersions(canvasId))
      .filter((v) => v.origin !== 'mint' && v.summary)
      .slice(0, 2)
      .map((v) => v.summary as string);

    const editResult = await runCanvasEditDecision({
      prompt: currentSharepic?.region
        ? withRegionHint(
            instruction,
            elementsInRegion(
              stateForRegion(state, currentSharepic.region),
              descriptor,
              currentSharepic.region
            ),
            null
          )
        : instruction,
      snapshot: buildSharepicSnapshot(descriptor, state),
      capabilities: sharepicCapabilitiesView(descriptor),
      chatEdit: { recentEditSummaries },
      logTag: 'sharepic_edit',
    });

    if (!editResult.ok) {
      sse.send('sharepic_edit_error', { variantId: target.variantId, error: editResult.error });
      await finishWithText(
        args,
        'Die Änderung hat leider nicht geklappt. Magst du sie anders formulieren?'
      );
      return true;
    }

    const { operations, dropped, summary, reply } = editResult;
    if (operations.length === 0) {
      // A reasoned decline or a question back: nothing to apply or version.
      await finishWithText(args, reply);
      return true;
    }

    const outcome = await applySharepicOpsToCanvas({
      canvasId,
      variantId: target.variantId,
      canvasType: target.canvasType,
      descriptor,
      state,
      // The planner drops kinds the template cannot do; the descriptor rejects
      // them again here so the reply names them instead of confirming them.
      operations: [...operations, ...dropped],
      summary,
      userId,
      sse,
      req,
    });

    if (!outcome.ok) {
      sse.send('sharepic_edit_error', { variantId: target.variantId, error: outcome.reason });
      await finishWithText(
        args,
        outcome.rejected[0]?.reason
          ? `Das kann ich bei dieser Vorlage leider nicht ändern (${outcome.rejected[0].reason}). ` +
              'Für Feinarbeit kannst du das Sharepic im Studio öffnen.'
          : 'Ich konnte daraus keine Änderung ableiten. Magst du es konkreter beschreiben?'
      );
      return true;
    }

    await finishWithText(args, appendRejectedOpsNote(reply, outcome.rejected), [
      {
        toolCallId: `tc_${Date.now()}`,
        toolName: 'sharepic_edit',
        args: { query: instruction },
        result: {
          canvasId,
          variantId: target.variantId,
          version: outcome.version,
          summary,
          canvasType: target.canvasType,
        },
      },
    ]);

    return true;
  } catch (error) {
    log.error('[SharepicEdit] Edit turn failed:', error);
    if (!sse.isEnded()) {
      sse.send('sharepic_edit_error', {
        error: toUserFacingMessage(error, 'Unbekannter Fehler'),
      });
      // A refused read or write (newer document, value that cannot be stored) is no use retrying;
      // an unreachable live state says so in its own words instead of the generic sentence.
      await finishWithText(
        args,
        error instanceof CanvasWriteRefusedError ||
          error instanceof CanvasDocumentNewerReadError ||
          error instanceof CanvasLiveStateUnavailableError
          ? error.message
          : 'Bei der Bearbeitung ist etwas schiefgelaufen. Versuch es bitte noch einmal.'
      );
    }
    return true;
  }
}
