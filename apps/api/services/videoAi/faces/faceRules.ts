/**
 * Adapted from zhouxiaoka/autoclip (MIT), backend/services/studio/framing.py
 *
 * Rules that decide whether a YuNet box may centre a crop: a face that looks at the camera
 * (`isFrontal`), a box that is plausibly a face (`reliableBox`), the picture-in-picture window of
 * a sign-language interpreter (`isSignWindow`), and how much the mouth moved between two frames.
 */
import { type DetectedFace } from './yunet.js';

/** Close-up score below this is a false box (backs of heads land near 0.64). */
export const MIN_SCORE = 0.72;
/** Face width below this fraction of the frame is too small to frame on. */
export const MIN_FACE = 0.035;
/** A box wider than this fraction of the frame is not a face. */
export const MAX_FACE = 0.55;
/** A box this wide that touches the frame edge is a stuck false detection. */
export const EDGE_FACE = 0.22;
/** A three-quarter face (nose ~0.08 outside the eyes) is still frontal. */
const NOSE_OUTSIDE = 0.09;
/** Extra room only when both eyes are clearly open. */
const NOSE_OPEN = 0.13;
/** Eye-span / face-width that earns the extra nose room. */
const OPEN_EYE = 0.3;
/** Eye-span / face-width below this is a collapsed, non-frontal landmark set. */
const FRONTAL_EYE_MIN = 0.15;

/**
 * True when the landmarks read as a face looking at the camera. Eye-span alone moves with scale,
 * so the stable reject is a nose outside the eye span, a collapsed eye span, or an order that is
 * not eyes, nose, mouth.
 */
export function isFrontal(face: DetectedFace): boolean {
  if (face.w <= 1 || face.h <= 1 || face.landmarks.length < 5) return false;
  if (face.score < MIN_SCORE) return false;
  const [rightEye, leftEye, nose, mouthA, mouthB] = face.landmarks;
  const eyeRatio = Math.abs(leftEye[0] - rightEye[0]) / face.w;
  if (eyeRatio < FRONTAL_EYE_MIN) return false;
  const eyeLeft = Math.min(rightEye[0], leftEye[0]);
  const eyeRight = Math.max(rightEye[0], leftEye[0]);
  const outside =
    nose[0] < eyeLeft ? eyeLeft - nose[0] : nose[0] > eyeRight ? nose[0] - eyeRight : 0;
  const outsideRatio = outside / face.w;
  if (outsideRatio > NOSE_OPEN || (outsideRatio > NOSE_OUTSIDE && eyeRatio < OPEN_EYE)) {
    return false;
  }
  const eyeY = (rightEye[1] + leftEye[1]) / 2;
  const mouthY = (mouthA[1] + mouthB[1]) / 2;
  return eyeY < nose[1] && nose[1] < mouthY + 0.1 * face.h;
}

/** A box good enough to centre a crop on: close-up score, not huge, not stuck to the edge. */
export function reliableBox(face: DetectedFace, frameWidth: number): boolean {
  if (frameWidth <= 0 || face.w <= 0) return false;
  if (face.score < MIN_SCORE) return false;
  if (face.w < MIN_FACE * frameWidth || face.w > MAX_FACE * frameWidth) return false;
  return !(face.w >= EDGE_FACE * frameWidth && (face.x <= 1 || face.x + face.w >= frameWidth - 1));
}

/**
 * The interpreter's picture-in-picture window of a parliament broadcast: small, top right.
 * Normalised top-origin coordinates (the Python original measured y from the bottom).
 */
export function isSignWindow(box: { cx: number; cy: number; w: number }): boolean {
  return box.cx > 0.72 && box.cy < 0.4 && box.w < 0.09;
}

/** Mean absolute grey difference inside the mouth box; both images are width x height, row-major. */
export function mouthMotion(
  face: DetectedFace,
  greyA: Uint8Array,
  greyB: Uint8Array,
  width: number,
  height: number
): number {
  const [, , , mouthA, mouthB] = face.landmarks;
  const left = Math.trunc(Math.max(0, Math.min(mouthA[0], mouthB[0]) - face.w * 0.1));
  const right = Math.trunc(Math.min(width, Math.max(mouthA[0], mouthB[0]) + face.w * 0.1));
  const top = Math.trunc(Math.max(0, Math.min(mouthA[1], mouthB[1]) - face.h * 0.12));
  const bottom = Math.trunc(Math.min(height, Math.max(mouthA[1], mouthB[1]) + face.h * 0.2));
  if (right <= left || bottom <= top) return 0;
  let sum = 0;
  for (let y = top; y < bottom; y++) {
    for (let x = left; x < right; x++) {
      sum += Math.abs(greyA[y * width + x] - greyB[y * width + x]);
    }
  }
  return sum / ((right - left) * (bottom - top));
}
