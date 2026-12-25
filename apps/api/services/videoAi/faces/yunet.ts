import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { createLogger } from '../../../utils/logger.js';

import type * as Ort from 'onnxruntime-node';

const log = createLogger('videoAi:yunet');

export interface DetectedFace {
  x: number;
  y: number;
  w: number;
  h: number;
  score: number;
  /** YuNet order: right eye, left eye, nose, right mouth corner, left mouth corner. */
  landmarks: [number, number][];
}

/** bgr24, row-major. */
export interface BgrFrame {
  data: Uint8Array;
  width: number;
  height: number;
}

export interface YunetDetector {
  /** `scoreThreshold` defaults to the tracking threshold (0.6). */
  detect(frame: BgrFrame, opts?: { scoreThreshold?: number }): Promise<DetectedFace[]>;
}

export const YUNET_INPUT = 640;
const STRIDES = [8, 16, 32] as const;
const TRACK_SCORE = 0.6;
const MODEL_PATH = fileURLToPath(
  new URL('../../../assets/models/face_detection_yunet_2023mar.onnx', import.meta.url)
);

// Verified 2026-12-08 on a real 640x360 interview frame: BGR channel order, 0-255 values and the
// OpenCV-style decoding below put both boxes on the faces (eyes above nose above mouth).
export function letterbox(frame: BgrFrame): { tensor: Float32Array; scale: number } {
  const scale = YUNET_INPUT / Math.max(frame.width, frame.height);
  const dw = Math.min(YUNET_INPUT, Math.round(frame.width * scale));
  const dh = Math.min(YUNET_INPUT, Math.round(frame.height * scale));
  const plane = YUNET_INPUT * YUNET_INPUT;
  const tensor = new Float32Array(3 * plane);
  for (let y = 0; y < dh; y++) {
    const sy = Math.min(frame.height - 1, Math.floor(y / scale));
    for (let x = 0; x < dw; x++) {
      const sx = Math.min(frame.width - 1, Math.floor(x / scale));
      const src = (sy * frame.width + sx) * 3;
      const dst = y * YUNET_INPUT + x;
      tensor[dst] = frame.data[src];
      tensor[plane + dst] = frame.data[src + 1];
      tensor[2 * plane + dst] = frame.data[src + 2];
    }
  }
  return { tensor, scale };
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

function iou(a: DetectedFace, b: DetectedFace): number {
  const ix = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const iy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const inter = ix * iy;
  const union = a.w * a.h + b.w * b.h - inter;
  return union > 0 ? inter / union : 0;
}

/** Decodes the raw YuNet heads into faces in 640-px letterbox coordinates. */
export function decodeYunet(
  outputs: Record<string, Float32Array>,
  opts: { scoreThreshold?: number; nmsThreshold?: number; topK?: number } = {}
): DetectedFace[] {
  const scoreThreshold = opts.scoreThreshold ?? TRACK_SCORE;
  const nmsThreshold = opts.nmsThreshold ?? 0.3;
  const topK = opts.topK ?? 50;
  const candidates: DetectedFace[] = [];

  for (const s of STRIDES) {
    const cls = outputs[`cls_${s}`];
    const obj = outputs[`obj_${s}`];
    const bbox = outputs[`bbox_${s}`];
    const kps = outputs[`kps_${s}`];
    const cols = YUNET_INPUT / s;
    for (let i = 0; i < cols * cols; i++) {
      const score = Math.sqrt(clamp01(cls[i]) * clamp01(obj[i]));
      if (score < scoreThreshold) continue;
      const row = Math.floor(i / cols);
      const col = i % cols;
      const cx = (col + bbox[i * 4]) * s;
      const cy = (row + bbox[i * 4 + 1]) * s;
      const w = Math.exp(bbox[i * 4 + 2]) * s;
      const h = Math.exp(bbox[i * 4 + 3]) * s;
      const landmarks: [number, number][] = [];
      for (let n = 0; n < 5; n++) {
        landmarks.push([(kps[i * 10 + 2 * n] + col) * s, (kps[i * 10 + 2 * n + 1] + row) * s]);
      }
      candidates.push({ x: cx - w / 2, y: cy - h / 2, w, h, score, landmarks });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  const kept: DetectedFace[] = [];
  for (const c of candidates) {
    if (kept.length >= topK) break;
    if (kept.every((k) => iou(k, c) <= nmsThreshold)) kept.push(c);
  }
  return kept;
}

type OrtModule = typeof Ort;

/** After a failed load, wait this long before trying again (a transient EMFILE must not last forever). */
export const SESSION_RETRY_MS = 5 * 60 * 1000;

/** Caches a loader's success; a failure yields null, is logged, and is retried only after `retryMs`. */
export function createRetryingLoader<T>(
  load: () => Promise<T>,
  opts: { retryMs?: number; now?: () => number } = {}
): () => Promise<T | null> {
  const retryMs = opts.retryMs ?? SESSION_RETRY_MS;
  const now = opts.now ?? Date.now;
  let pending: Promise<T | null> | null = null;
  let failedAt: number | null = null;
  return () => {
    if (pending) return pending;
    if (failedAt !== null && now() - failedAt < retryMs) return Promise.resolve(null);
    const attempt: Promise<T | null> = load().then(
      (value) => {
        failedAt = null;
        return value;
      },
      (err: unknown) => {
        log.warn(`YuNet unavailable, face tracking disabled: ${(err as Error).message}`);
        failedAt = now();
        pending = null;
        return null;
      }
    );
    pending = attempt;
    return attempt;
  };
}

const getSession = createRetryingLoader(async () => {
  if (!existsSync(MODEL_PATH)) throw new Error(`model missing at ${MODEL_PATH}`);
  // EU-hosted: the Linux onnxruntime build ships Microsoft 1DS telemetry; keep it off before first load.
  process.env.ORT_DISABLE_TELEMETRY ??= '1';
  const ort: OrtModule = await import('onnxruntime-node');
  const session = await ort.InferenceSession.create(MODEL_PATH, { intraOpNumThreads: 2 });
  return { ort, session };
});

export async function loadYunet(): Promise<YunetDetector | null> {
  const loaded = await getSession();
  if (!loaded) return null;
  const { ort, session } = loaded;
  return {
    async detect(frame, opts) {
      const { tensor, scale } = letterbox(frame);
      const result = await session.run({
        input: new ort.Tensor('float32', tensor, [1, 3, YUNET_INPUT, YUNET_INPUT]),
      });
      const outputs: Record<string, Float32Array> = {};
      for (const name of session.outputNames) outputs[name] = result[name].data as Float32Array;
      return decodeYunet(outputs, opts).map((f) => ({
        x: f.x / scale,
        y: f.y / scale,
        w: f.w / scale,
        h: f.h / scale,
        score: f.score,
        landmarks: f.landmarks.map(([lx, ly]): [number, number] => [lx / scale, ly / scale]),
      }));
    },
  };
}
