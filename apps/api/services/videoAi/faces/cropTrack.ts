/**
 * Crop track of one timeline piece: turns a sampled face track into window-centre keys.
 *
 * Port of the framing maths from AutoClip (MIT licence), backend/services/studio/framing.py:
 * `window_fraction`, `crop_x_for_subject`, `segment_track`, `_steady`, `_with_ease`,
 * `_absorb_short`. Differences: a speaker change cuts hard instead of easing; works on a face track sampled by `observeFaces`, emits keys on the
 * output clock (EDL `VideoAiCrop`) instead of ffmpeg crop expressions, and a piece carries one mode.
 *
 * Pure: no I/O, no clocks.
 */
import {
  type VideoAiCrop,
  type VideoAiCropKey,
  type VideoAiFaceBox,
  type VideoAiFormat,
  type VideoAiZoom,
} from '@gruenerator/contracts';

import { type FaceSample, type FaceTrack } from './observeFaces.js';

/** Seconds between two samples of a face track (one A/B frame pair per second). */
export const SAMPLE_INTERVAL = 1;
/** Mouth motion at or above this means "speaking". */
export const MOTION_THRESHOLD = 4.0;
/** Samples a new position must persist before the window moves. */
export const MIN_HOLD = 2;
/** Normalised crop position distance below which two positions are the same framing. */
export const MIN_JUMP = 0.12;
/** Seconds; a direction change closer than this is jitter and is dropped. */
export const REVERSAL_GAP = 0.8;
/** Seconds; segments shorter than this are absorbed by a neighbour. */
export const MIN_SEGMENT = 1.2;
/** A window fraction at or above this means no crop is needed. */
export const NO_CROP_FRACTION = 0.98;
/**
 * Share of a shot's samples that must name a crop target before the shot crops. A wide shot
 * (hall, audience) shows a single small face only now and then; those few votes used to frame
 * the whole shot (#6341). Measured on the local test set: 0.14 to 0.39 fixes that miss without
 * losing a hit; from 0.4 a conference stream is lost whose speaker is found in just under 40 %
 * of the samples.
 */
export const MIN_CROP_SHARE = 0.25;
/** Crop height / source height for zoom `nah`. */
export const ZOOM_NAH_SCALE = 0.8;

const EDGE_TOUCH = 0.02;
/** A last speaker counts as still visible when a frontal face is this close to their place. */
const SAME_PERSON_DISTANCE = 0.15;

const FORMAT_ASPECT: Record<VideoAiFormat, number> = {
  '9:16': 9 / 16,
  '4:5': 4 / 5,
  '1:1': 1,
  '16:9': 16 / 9,
};

/** Width of the crop window as a fraction of the source width, at full source height. */
export function windowFraction(
  source: { width: number; height: number },
  format: VideoAiFormat
): number {
  return Math.min(1, (FORMAT_ASPECT[format] * source.height) / source.width);
}

function cropXForCenter(centerX: number, fraction: number): number {
  if (fraction >= 1) return 0.5;
  return Math.max(0, Math.min(1, (centerX - fraction / 2) / (1 - fraction)));
}

/** Places the window on a face box; a head cut by the frame border gets room on its inner side. */
function cropXForSubject(centerX: number, width: number, fraction: number): number {
  if (fraction >= 1 || width <= 1e-6) return cropXForCenter(centerX, fraction);
  const left = centerX - width / 2;
  const right = centerX + width / 2;
  const touchesLeft = left <= EDGE_TOUCH;
  const touchesRight = right >= 1 - EDGE_TOUCH;
  if (touchesLeft === touchesRight) return cropXForCenter(centerX, fraction);
  const pad = Math.min(width, fraction / 2);
  const needLeft = touchesLeft ? centerX : Math.max(0, left - pad);
  const needRight = touchesLeft ? Math.min(1, right + pad) : centerX;
  if (needRight - needLeft > fraction + 1e-6) return cropXForCenter(centerX, fraction);
  return cropXForCenter((needLeft + needRight) / 2, fraction);
}

interface Point {
  /** Source time the framing starts at. */
  start: number;
  cropX: number;
  y: number;
}

interface Vote {
  t: number;
  cropX: number;
  y: number;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Hold segments: the window moves only when a clearly different position persists. */
function segmentTrack(votes: Vote[], shotStart: number): Point[] {
  if (votes.length === 0) return [];
  let current = votes[0];
  const track: Point[] = [{ start: shotStart, cropX: current.cropX, y: current.y }];
  let pending: Vote[] = [];
  for (const vote of votes.slice(1)) {
    if (Math.abs(vote.cropX - current.cropX) < MIN_JUMP) {
      pending = [];
      continue;
    }
    if (pending.length > 0 && Math.abs(vote.cropX - pending[0].cropX) >= MIN_JUMP) pending = [];
    pending.push(vote);
    if (pending.length >= MIN_HOLD) {
      current = {
        t: pending[0].t,
        cropX: median(pending.map((p) => p.cropX)),
        y: median(pending.map((p) => p.y)),
      };
      track.push({ start: pending[0].t, cropX: current.cropX, y: current.y });
      pending = [];
    }
  }
  return track;
}

/** Drops a change that lasts under MIN_SEGMENT; a shot that is itself that short stays. */
function absorbShort(points: Point[], shotStart: number, shotEnd: number): Point[] {
  if (shotEnd - shotStart < MIN_SEGMENT || points.length <= 1) return points;
  let out = points.map((p) => ({ ...p }));
  for (let pass = 0; pass < 12 && out.length > 1; pass++) {
    let short = -1;
    for (let i = 0; i < out.length; i++) {
      const end = i + 1 < out.length ? out[i + 1].start : shotEnd;
      if (end - out[i].start < MIN_SEGMENT - 1e-6) {
        short = i;
        break;
      }
    }
    if (short < 0) break;
    if (short === 0) out = [{ ...out[1], start: out[0].start }, ...out.slice(2)];
    else out = [...out.slice(0, short), ...out.slice(short + 1)];
  }
  return out;
}

/** Drops duplicate framing and a reversal that lands inside the jitter window. */
function steady(points: Point[]): Point[] {
  const kept: Point[] = [];
  for (const point of points) {
    const last = kept[kept.length - 1];
    if (!last) {
      kept.push(point);
      continue;
    }
    if (Math.abs(point.cropX - last.cropX) < MIN_JUMP) continue;
    const before = kept[kept.length - 2];
    if (before) {
      const d1 = last.cropX - before.cropX;
      const d2 = point.cropX - last.cropX;
      if (d1 * d2 < 0 && point.start - last.start < REVERSAL_GAP) continue;
    }
    kept.push(point);
  }
  return kept;
}

type Face = FaceSample['faces'][number];

type SampleVerdict =
  { kind: 'none' } | { kind: 'fit' } | { kind: 'crop'; face: Face; speaking: boolean };

function span(faces: Face[]): number {
  const left = Math.min(...faces.map((f) => f.cx - f.w / 2));
  const right = Math.max(...faces.map((f) => f.cx + f.w / 2));
  return right - left;
}

/** Per sample: who to frame, or a vote for the whole frame. `lastSpeaker` is carried by the caller. */
function judge(
  sample: FaceSample,
  fraction: number,
  lastSpeaker: { cx: number } | null
): SampleVerdict {
  const frontal = sample.faces.filter((f) => f.frontal);
  if (frontal.length === 0) return { kind: 'none' };
  const speakers = frontal.filter((f) => f.motion >= MOTION_THRESHOLD);
  let target: Face | null = null;
  let speaking = false;
  if (speakers.length === 1) {
    target = speakers[0];
    speaking = true;
  } else if (speakers.length > 1) {
    if (span(speakers) > fraction) return { kind: 'fit' };
    target = speakers.reduce((a, b) => (b.motion > a.motion ? b : a));
    speaking = true;
  } else if (lastSpeaker) {
    const near = frontal
      .filter((f) => Math.abs(f.cx - lastSpeaker.cx) <= SAME_PERSON_DISTANCE)
      .sort((a, b) => Math.abs(a.cx - lastSpeaker.cx) - Math.abs(b.cx - lastSpeaker.cx));
    target = near[0] ?? null;
  }
  if (!target) {
    if (frontal.length >= 2 && span(frontal) > fraction) return { kind: 'fit' };
    target = frontal.reduce((a, b) => (b.w * b.h > a.w * a.h ? b : a));
  }
  if (target.w > fraction) return { kind: 'fit' };
  return { kind: 'crop', face: target, speaking };
}

interface Shot {
  start: number;
  end: number;
  /** null = whole frame. */
  points: Point[] | null;
}

function buildShot(samples: FaceSample[], start: number, end: number, fraction: number): Shot {
  let lastSpeaker: { cx: number } | null = null;
  const votes: Vote[] = [];
  let fitVotes = 0;
  for (const sample of samples) {
    const verdict = judge(sample, fraction, lastSpeaker);
    if (verdict.kind === 'fit') fitVotes++;
    if (verdict.kind !== 'crop') continue;
    if (verdict.speaking) lastSpeaker = { cx: verdict.face.cx };
    votes.push({
      t: sample.t,
      cropX: cropXForSubject(verdict.face.cx, verdict.face.w, fraction),
      y: verdict.face.cy,
    });
  }
  if (
    votes.length === 0 ||
    fitVotes > samples.length / 2 ||
    votes.length < samples.length * MIN_CROP_SHARE
  ) {
    return { start, end, points: null };
  }
  const points = steady(absorbShort(segmentTrack(votes, start), start, end));
  return { start, end, points };
}

const round2 = (n: number): number => Math.round(n * 100) / 100;
const round3 = (n: number): number => Math.round(n * 1000) / 1000;

export function deriveCrop(input: {
  track: FaceTrack | null | undefined;
  source: { width: number; height: number } | null;
  format: VideoAiFormat;
  piece: { sourceStart: number; sourceEnd: number; outStart: number };
  sceneCuts: readonly number[];
  zoom: VideoAiZoom | null | undefined;
}): VideoAiCrop | null {
  const { track, source, format, piece, zoom } = input;
  if (!track || !source) return null;
  // A future track format must not be misread as version 1.
  if (track.version !== 1) return null;
  const fraction = windowFraction(source, format);
  if (fraction >= NO_CROP_FRACTION) return null;

  const { sourceStart, sourceEnd, outStart } = piece;
  const outEnd = outStart + (sourceEnd - sourceStart);
  const bounds = [
    sourceStart,
    ...[...input.sceneCuts].filter((c) => c > sourceStart && c < sourceEnd).sort((a, b) => a - b),
    sourceEnd,
  ];
  const shots: Shot[] = [];
  for (let i = 0; i + 1 < bounds.length; i++) {
    let samples = track.samples.filter((s) => s.t >= bounds[i] && s.t < bounds[i + 1]);
    if (samples.length === 0) {
      // A shot shorter than the sample spacing holds no sample. Borrow the nearest one within one
      // interval of the shot's midpoint, unless a scene cut (any, also outside the piece) lies
      // between them: a sample belongs to the shot that starts at or before its time.
      const mid = (bounds[i] + bounds[i + 1]) / 2;
      const separated = (t: number): boolean =>
        input.sceneCuts.some((c) => c > Math.min(t, mid) && c <= Math.max(t, mid));
      let nearest: FaceSample | null = null;
      for (const s of track.samples) {
        if (Math.abs(s.t - mid) > SAMPLE_INTERVAL || separated(s.t)) continue;
        if (!nearest || Math.abs(s.t - mid) < Math.abs(nearest.t - mid)) nearest = s;
      }
      if (nearest) samples = [{ ...nearest, t: bounds[i] }];
    }
    shots.push(buildShot(samples, bounds[i], bounds[i + 1], fraction));
  }

  const fitCrop: VideoAiCrop = { mode: 'fit', keys: [{ t: round2(outStart), x: 0.5 }] };
  const firstCrop = shots.find((s) => s.points && s.points.length > 0)?.points?.[0];
  if (!firstCrop) return fitCrop;

  const nah = zoom === 'nah';
  const centreOf = (cropX: number): number => round3(fraction / 2 + cropX * (1 - fraction));
  const yOf = (y: number): number =>
    round3(Math.max(ZOOM_NAH_SCALE / 2, Math.min(1 - ZOOM_NAH_SCALE / 2, y)));
  const outTime = (src: number): number =>
    round2(Math.max(outStart, Math.min(outEnd, outStart + (src - sourceStart))));

  const keys: VideoAiCropKey[] = [];
  const push = (srcT: number, p: Point): void => {
    const key: VideoAiCropKey = { t: outTime(srcT), x: centreOf(p.cropX) };
    if (nah) {
      key.y = yOf(p.y);
      key.scale = ZOOM_NAH_SCALE;
    }
    const last = keys[keys.length - 1];
    if (last && last.t === key.t && last.x === key.x && last.y === key.y) return;
    keys.push(key);
  };

  let held: Point = firstCrop;
  for (const shot of shots) {
    const points =
      shot.points && shot.points.length > 0 ? shot.points : [{ ...held, start: shot.start }];
    points.forEach((point, index) => {
      // A shot start or a speaker change: close the previous framing there, then
      // jump. AutoClip eases a speaker change over 0.45 s (`_with_ease`); a slow
      // sideways pan reads as dated in reels, so we cut hard instead (08.12.2026).
      if (index > 0 || keys.length > 0) push(point.start, held);
      push(point.start, point);
      held = point;
    });
  }
  return { mode: 'crop', keys };
}

/** The face the piece is about at one sample: the speaker, else the biggest frontal face. */
function subjectOf(sample: FaceSample): Face | null {
  const frontal = sample.faces.filter((f) => f.frontal);
  if (frontal.length === 0) return null;
  const speakers = frontal.filter((f) => f.motion >= MOTION_THRESHOLD);
  if (speakers.length > 0) return speakers.reduce((a, b) => (b.motion > a.motion ? b : a));
  return frontal.reduce((a, b) => (b.w * b.h > a.w * a.h ? b : a));
}

const clamp01 = (n: number): number => Math.max(0, Math.min(1, n));

/**
 * Where the speaker's face sits in the OUTPUT frame of a piece (after the crop): median box over
 * the piece's samples, mapped through the crop window at the piece's middle, or through the
 * letterboxed whole frame for `fit` / no crop. x/y = top-left corner, all 0..1. Null without data.
 */
export function faceBoxFor(input: {
  track: FaceTrack | null | undefined;
  source: { width: number; height: number } | null;
  format: VideoAiFormat;
  piece: { sourceStart: number; sourceEnd: number; outStart: number };
  crop: VideoAiCrop | null;
}): VideoAiFaceBox | null {
  const { track, source, format, piece, crop } = input;
  if (!track || !source || track.version !== 1) return null;

  let samples = track.samples.filter((s) => s.t >= piece.sourceStart && s.t < piece.sourceEnd);
  if (samples.length === 0) {
    const mid = (piece.sourceStart + piece.sourceEnd) / 2;
    const near = track.samples
      .filter((s) => Math.abs(s.t - mid) <= SAMPLE_INTERVAL)
      .sort((a, b) => Math.abs(a.t - mid) - Math.abs(b.t - mid))[0];
    samples = near ? [near] : [];
  }
  const faces = samples.map(subjectOf).filter((f): f is Face => f !== null);
  if (faces.length === 0) return null;
  const cx = median(faces.map((f) => f.cx));
  const cy = median(faces.map((f) => f.cy));
  const w = median(faces.map((f) => f.w));
  const h = median(faces.map((f) => f.h));

  // Output frame as a window onto the source: [left, top, width, height] in source units.
  let win = { left: 0, top: 0, width: 1, height: 1 };
  if (crop?.mode === 'crop' && crop.keys.length > 0) {
    const fraction = windowFraction(source, format);
    const mid = piece.outStart + (piece.sourceEnd - piece.sourceStart) / 2;
    const key = [...crop.keys].filter((k) => k.t <= mid).pop() ?? crop.keys[0];
    const scale = key.scale ?? 1;
    const width = fraction * scale;
    win = { left: key.x - width / 2, top: (key.y ?? 0.5) - scale / 2, width, height: scale };
  } else {
    // Whole frame inside the output, bars on the short side.
    const sourceAspect = source.width / source.height;
    const outAspect = FORMAT_ASPECT[format];
    if (sourceAspect > outAspect) {
      const height = outAspect / sourceAspect;
      win = { left: 0, top: -(1 - height) / 2 / height, width: 1, height: 1 / height };
    } else if (sourceAspect < outAspect) {
      const width = sourceAspect / outAspect;
      win = { left: -(1 - width) / 2 / width, top: 0, width: 1 / width, height: 1 };
    }
  }
  const x = clamp01((cx - w / 2 - win.left) / win.width);
  const y = clamp01((cy - h / 2 - win.top) / win.height);
  return {
    x: round3(x),
    y: round3(y),
    w: round3(Math.min(w / win.width, 1 - x)),
    h: round3(Math.min(h / win.height, 1 - y)),
  };
}
