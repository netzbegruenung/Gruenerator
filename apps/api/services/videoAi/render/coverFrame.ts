/**
 * Which moment of the finished video is the cover: the one with the largest
 * frontal face. The face track lives in clip time, so a sample counts only
 * while its piece shows that second; the result is the output time.
 */
import { type VideoAiTimeline } from '@gruenerator/contracts';

import { type StoredVideoAiAnalysis } from '../projectTypes.js';

export function coverFrame(
  analysis: Pick<StoredVideoAiAnalysis, 'clips'>,
  timeline: Pick<VideoAiTimeline, 'pieces' | 'duration'>
): number {
  const clips = new Map(analysis.clips.map((c) => [c.clipId, c]));
  let best: { area: number; at: number } | null = null;
  for (const piece of timeline.pieces) {
    for (const sample of clips.get(piece.clipId)?.faces?.samples ?? []) {
      if (sample.t < piece.sourceStart || sample.t >= piece.sourceEnd) continue;
      for (const face of sample.faces) {
        if (!face.frontal) continue;
        const area = face.w * face.h;
        if (best === null || area > best.area) {
          best = { area, at: piece.outStart + (sample.t - piece.sourceStart) };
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
