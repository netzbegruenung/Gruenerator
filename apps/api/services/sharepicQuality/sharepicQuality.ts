/**
 * Sharepics zur Qualitätskontrolle: eine Kopie der Spec eines Chat-Sharepics,
 * damit Instanz-Admins sehen, wie gut die Erstellung funktioniert.
 *
 * Nur nach Einwilligung (`profiles.sharepic_quality_consent = true`, eingeholt
 * im Web beim ersten Sharepic, widerrufbar unter Einstellungen → Datenschutz).
 * Die Datenschutzerklärung sagt dazu zu, und jede Zusage hat hier ihre Stelle:
 *
 * - Nie gespeichert: eigene Fotos (`upload:N`, mitgeschickte `photos`),
 *   Vorlagen-Fotos (`vorlage:`), Freisteller und Steckbriefe
 *   (`structuralSkipReason`), Sharepics aus temporären Chats und aus Chats,
 *   die nicht der Person gehören.
 * - Jedes übrige Foto (Stock, KI-Bild) prüft YuNet auf diesem Server auf
 *   Gesichter (`FACE_SCORE` niedrig angesetzt: lieber eine Kopie zu wenig).
 *   Ist der Detektor nicht da oder ein Foto nicht lesbar, wird nicht gespeichert.
 * - Gespeichert wird nur die Spec, kein Bild; die Admin-Ansicht zeigt sie ohne
 *   Person. Die Zeile fällt mit dem Canvas, mit dem Konto, mit dem Widerruf
 *   (`deleteSharepicSamplesOf`) und nach `RETENTION_DAYS` (Sweeper).
 */
import {
  isSharepicUploadId,
  isSharepicVorlageRef,
  parseSharepicChatProps,
  sharepicVariantSchema,
  SHAREPIC_SCENE_REF,
  type SharepicQualityListResponse,
  type SharepicVariant,
} from '@gruenerator/contracts';
import sharp from 'sharp';

import { getPostgresInstance } from '../../database/services/PostgresService/PostgresService.js';
import { createIntervalWorker } from '../../utils/intervalWorker.js';
import { createLogger } from '../../utils/logger.js';
import { loadSource } from '../sharepicCreator/cutOut.js';
import { loadYunet, type BgrFrame, type YunetDetector } from '../videoAi/faces/yunet.js';

const log = createLogger('sharepicQuality');

export const RETENTION_DAYS = 90;
/** YuNet's tracking threshold is 0.6; lower here, a missed face is the expensive error. */
export const FACE_SCORE = 0.5;
export const PAGE_SIZE = 24;

const STOCK_FILE = /^[\w.-]+\.jpe?g$/i;

export type SkipReason =
  | 'no_consent'
  | 'not_creator'
  | 'own_photo'
  | 'catalogue_photo'
  | 'cut_out'
  | 'steckbrief'
  | 'detector_unavailable'
  | 'photo_unreadable'
  | 'face';

/**
 * Why a sharepic is never stored, judged from its props alone; `null` = its
 * photos may be checked for faces. Walks the whole spec instead of naming
 * fields, so a photo in a future element kind is not overlooked.
 */
export function structuralSkipReason(initialProps: unknown): SkipReason | null {
  if (
    initialProps &&
    typeof initialProps === 'object' &&
    Array.isArray((initialProps as { photos?: unknown }).photos) &&
    (initialProps as { photos: unknown[] }).photos.length > 0
  ) {
    return 'own_photo';
  }
  let reason: SkipReason | null = null;
  const visit = (value: unknown): void => {
    if (reason) return;
    if (typeof value === 'string') {
      if (isSharepicUploadId(value)) reason = 'own_photo';
      else if (isSharepicVorlageRef(value)) reason = 'catalogue_photo';
      return;
    }
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    if (value && typeof value === 'object') {
      const node = value as Record<string, unknown>;
      if (node.type === 'steckbrief') reason = 'steckbrief';
      else if (node.type === 'bild' && node.freisteller) reason = 'cut_out';
      else Object.values(node).forEach(visit);
    }
  };
  visit(initialProps);
  return reason;
}

/** Every photo the sharepic shows: stock file names and painted `ki:` images. */
export function photoRefs(initialProps: unknown): string[] {
  const refs = new Set<string>();
  const visit = (value: unknown): void => {
    if (typeof value === 'string') {
      if (SHAREPIC_SCENE_REF.test(value) || STOCK_FILE.test(value)) refs.add(value);
    } else if (Array.isArray(value)) value.forEach(visit);
    else if (value && typeof value === 'object') Object.values(value).forEach(visit);
  };
  visit(initialProps);
  return [...refs];
}

async function toBgr(image: Buffer): Promise<BgrFrame> {
  const { data, info } = await sharp(image)
    .rotate()
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  // sharp hands out greyscale as 3 channels too; anything else would be a garbled
  // frame without a face in it, so it fails closed (photo_unreadable).
  if (info.channels !== 3) throw new Error(`unexpected ${info.channels} channels`);
  const bgr = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i += 3) {
    bgr[i] = data[i + 2];
    bgr[i + 1] = data[i + 1];
    bgr[i + 2] = data[i];
  }
  return { data: bgr, width: info.width, height: info.height };
}

function crop(frame: BgrFrame, x: number, y: number, w: number, h: number): BgrFrame {
  const data = new Uint8Array(w * h * 3);
  for (let row = 0; row < h; row++) {
    const src = ((y + row) * frame.width + x) * 3;
    data.set(frame.data.subarray(src, src + w * 3), row * w * 3);
  }
  return { data, width: w, height: h };
}

/**
 * Whole image plus its four quadrants: YuNet sees the image at 640 px, and a
 * small face in the background of a large photo would shrink below what it finds.
 */
export async function hasFace(detector: YunetDetector, image: Buffer): Promise<boolean> {
  const frame = await toBgr(image);
  const halfW = Math.floor(frame.width / 2);
  const halfH = Math.floor(frame.height / 2);
  const views = [frame];
  if (halfW >= 64 && halfH >= 64) {
    for (const [x, y] of [
      [0, 0],
      [halfW, 0],
      [0, halfH],
      [halfW, halfH],
    ] as const) {
      views.push(crop(frame, x, y, halfW, halfH));
    }
  }
  for (const view of views) {
    if ((await detector.detect(view, { scoreThreshold: FACE_SCORE })).length > 0) return true;
  }
  return false;
}

type PhotoLoader = (ref: string, userId: string) => Promise<Buffer | null>;

export interface CaptureDeps {
  loadPhoto: PhotoLoader;
  detector: () => Promise<YunetDetector | null>;
}

const defaultDeps: CaptureDeps = {
  loadPhoto: (ref, userId) => loadSource(ref, userId, []),
  detector: loadYunet,
};

/** The faces gate; `null` = no photo shows a face. */
export async function faceSkipReason(
  initialProps: unknown,
  userId: string,
  deps: CaptureDeps = defaultDeps
): Promise<SkipReason | null> {
  const refs = photoRefs(initialProps);
  if (refs.length === 0) return null;
  const detector = await deps.detector();
  if (!detector) return 'detector_unavailable';
  for (const ref of refs) {
    const image = await deps.loadPhoto(ref, userId).catch(() => null);
    if (!image) return 'photo_unreadable';
    if (await hasFace(detector, image)) return 'face';
  }
  return null;
}

/**
 * Stores the sharepic if the person consented and nothing rules it out.
 * Never throws: the sharepic itself is saved either way.
 */
export async function captureSharepicSample(
  args: { userId: string; threadId: string; canvasId: string; variant: SharepicVariant },
  deps: CaptureDeps = defaultDeps
): Promise<'stored' | SkipReason> {
  const { userId, threadId, canvasId, variant } = args;
  try {
    const pg = getPostgresInstance();
    const owner = (await pg.query(
      `SELECT p.sharepic_quality_consent
       FROM chat_threads t
       JOIN profiles p ON p.id = t.user_id
       WHERE t.id = $1 AND t.user_id = $2 AND t.deleted_at IS NULL AND t.is_temporary = false`,
      [threadId, userId]
    )) as Array<{ sharepic_quality_consent: boolean | null }>;
    if (owner[0]?.sharepic_quality_consent !== true) return 'no_consent';

    if (!parseSharepicChatProps(variant.initialProps)) return 'not_creator';
    const reason =
      structuralSkipReason(variant.initialProps) ??
      (await faceSkipReason(variant.initialProps, userId, deps));
    if (reason) {
      log.info(`[capture] skipped canvas=${canvasId} reason=${reason}`);
      return reason;
    }

    // Consent is read again in the INSERT: a revocation during the face check wins.
    // FOR SHARE makes it a read of the latest row, not of the statement snapshot:
    // a revocation committing meanwhile is waited for and seen, and one that comes
    // later waits for this INSERT, so its DELETE sees the row.
    const inserted = (await pg.query(
      `INSERT INTO sharepic_quality_samples (canvas_id, user_id, variant)
       SELECT $1::uuid, $2::uuid, $3::jsonb
       WHERE EXISTS (
         SELECT 1 FROM profiles WHERE id = $2::uuid AND sharepic_quality_consent = true
         FOR SHARE
       )
       ON CONFLICT (canvas_id) DO NOTHING
       RETURNING canvas_id`,
      [canvasId, userId, JSON.stringify(variant)]
    )) as Array<{ canvas_id: string }>;
    if (inserted.length === 0) return 'no_consent';
    log.info(`[capture] stored canvas=${canvasId}`);
    return 'stored';
  } catch (error) {
    log.warn(`[capture] failed canvas=${canvasId}: ${(error as Error).message}`);
    return 'photo_unreadable';
  }
}

/** Widerruf: every stored copy of the person goes at once. */
export async function deleteSharepicSamplesOf(userId: string): Promise<number> {
  const rows = (await getPostgresInstance().query(
    `DELETE FROM sharepic_quality_samples WHERE user_id = $1 RETURNING canvas_id`,
    [userId]
  )) as Array<{ canvas_id: string }>;
  return rows.length;
}

function encodeCursor(createdKey: string, canvasId: string): string {
  return Buffer.from(JSON.stringify([createdKey, canvasId])).toString('base64url');
}

function decodeCursor(cursor: string): { createdKey: string; canvasId: string } | null {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (
      Array.isArray(parsed) &&
      parsed.length === 2 &&
      typeof parsed[0] === 'string' &&
      typeof parsed[1] === 'string' &&
      !Number.isNaN(Date.parse(parsed[0])) &&
      /^[0-9a-f-]{36}$/i.test(parsed[1])
    ) {
      return { createdKey: parsed[0], canvasId: parsed[1] };
    }
  } catch {
    // A broken cursor reads as none.
  }
  return null;
}

/**
 * Newest first, without the person. A sharepic in the Papierkorb drops out at
 * once (the join), its row goes with the purge (FK cascade). So does the copy
 * of a person who revoked, should the delete at revocation have failed — the
 * sweep then removes it.
 */
export async function listSharepicSamples(
  cursorText: string | null
): Promise<SharepicQualityListResponse> {
  const cursor = cursorText ? decodeCursor(cursorText) : null;
  const rows = (await getPostgresInstance().query(
    `SELECT s.canvas_id, s.created_at::text AS created_key, s.created_at, s.variant
     FROM sharepic_quality_samples s
     JOIN collaborative_documents d
       ON d.id = s.canvas_id AND d.deleted_at IS NULL AND d.is_deleted = false
     JOIN profiles p ON p.id = s.user_id AND p.sharepic_quality_consent = true
     WHERE s.created_at >= NOW() - ($1::int * INTERVAL '1 day')
       AND ($2::timestamptz IS NULL OR (s.created_at, s.canvas_id) < ($2::timestamptz, $3::uuid))
     ORDER BY s.created_at DESC, s.canvas_id DESC
     LIMIT ${PAGE_SIZE + 1}`,
    [RETENTION_DAYS, cursor?.createdKey ?? null, cursor?.canvasId ?? null]
  )) as Array<{ canvas_id: string; created_key: string; created_at: Date; variant: unknown }>;
  const page = rows.slice(0, PAGE_SIZE);
  const items = page.flatMap((r) => {
    const variant = sharepicVariantSchema.safeParse(r.variant);
    return variant.success
      ? [{ canvasId: r.canvas_id, createdAt: r.created_at.toISOString(), variant: variant.data }]
      : [];
  });
  const last = page[page.length - 1];
  return {
    items,
    nextCursor:
      rows.length > PAGE_SIZE && last ? encodeCursor(last.created_key, last.canvas_id) : null,
  };
}

export async function sweepExpiredSharepicSamples(): Promise<number> {
  const rows = (await getPostgresInstance().query(
    `DELETE FROM sharepic_quality_samples
     WHERE created_at < NOW() - ($1::int * INTERVAL '1 day')
        OR NOT EXISTS (
          SELECT 1 FROM profiles p
          WHERE p.id = sharepic_quality_samples.user_id AND p.sharepic_quality_consent = true
        )
     RETURNING canvas_id`,
    [RETENTION_DAYS]
  )) as Array<{ canvas_id: string }>;
  if (rows.length > 0) log.info(`[sweep] deleted ${rows.length} expired or revoked samples`);
  return rows.length;
}

const sweeper = createIntervalWorker({
  name: 'SharepicQualitySweeper',
  intervalMs: 6 * 60 * 60 * 1000,
  initialDelayMs: 10 * 60 * 1000,
  tick: async () => {
    await sweepExpiredSharepicSamples();
  },
});

export function startSharepicQualitySweeper(): void {
  sweeper.start();
}
