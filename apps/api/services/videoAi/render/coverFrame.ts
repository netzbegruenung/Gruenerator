/**
 * Which moment of the finished video is the cover: the one with the largest
 * frontal face, preferably not right at a cut. The face track lives in clip
 * time, so a sample counts only while its piece shows that second; the result
 * is the output time. `stillPiece` cuts that moment out of the timeline.
 */
import { type VideoAiTimeline } from '@gruenerator/contracts';

import { type StoredVideoAiAnalysis } from '../projectTypes.js';

/** A face closer than this to the start or end of its piece is taken only if there is no other. */
const CUT_MARGIN_SECONDS = 0.5;

export function coverFrame(
  analysis: Pick<StoredVideoAiAnalysis, 'clips'>,
  timeline: Pick<VideoAiTimeline, 'pieces' | 'duration'>
): number {
  const clips = new Map(analysis.clips.map((c) => [c.clipId, c]));
  let best: { area: number; at: number; clear: boolean } | null = null;
  for (const piece of timeline.pieces) {
    for (const sample of clips.get(piece.clipId)?.faces?.samples ?? []) {
      if (sample.t < piece.sourceStart || sample.t >= piece.sourceEnd) continue;
      const clear =
        sample.t - piece.sourceStart >= CUT_MARGIN_SECONDS &&
        piece.sourceEnd - sample.t >= CUT_MARGIN_SECONDS;
      for (const face of sample.faces) {
        if (!face.frontal) continue;
        const area = face.w * face.h;
        if (best === null || (clear === best.clear ? area > best.area : clear)) {
          best = { area, clear, at: piece.outStart + (sample.t - piece.sourceStart) };
        }
      }
    }
  }
  const first = timeline.pieces[0];
  const fallback = first ? (first.outStart + first.outEnd) / 2 : 0;
  const at = best?.at ?? fallback;
  // Keep clear of the very last frame.
  return Math.max(0, Math.min(at, Math.max(0, timeline.duration - 0.1)));
}

/** The single frame of the piece that shows output time `at`, as its own timeline piece. */
export function stillPiece(
  pieces: VideoAiTimeline['pieces'],
  at: number,
  fps: number
): VideoAiTimeline['pieces'][number] | undefined {
  const piece = pieces.find((p) => p.outStart <= at && at < p.outEnd) ?? pieces[0];
  if (!piece) return undefined;
  const sourceStart = piece.sourceStart + Math.max(0, at - piece.outStart);
  // Crop keys are in output time, so moving `outStart` to `at` keeps the window of that moment.
  return {
    ...piece,
    outStart: at,
    outEnd: at + 1 / fps,
    sourceStart,
    sourceEnd: sourceStart + 1 / fps,
  };
}
