/**
 * One version of a project, compiled for the editor: the source pieces to play
 * back to back, every caption word in output time (with the person's
 * corrections), and where each clip and asset streams from. The editor turns
 * this into its own overlays; nothing about its format leaks in here.
 */
import { VIDEO_AI_LAYOUT, type VideoAiTimeline } from '@gruenerator/contracts';

import { captionWordText } from './captionMatch.js';
import { deriveCrop, faceBoxFor } from './faces/cropTrack.js';
import { planContext } from './projectContext.js';
import { type ProjectRow } from './projectRepository.js';
import { type StoredVideoAiAnalysis, type StoredVideoAiVersion } from './projectTypes.js';
import { withTitleLines } from './render/titleLines.js';
import { buildTimeline } from './timeline.js';

export function compileTimeline(
  row: ProjectRow,
  analysis: StoredVideoAiAnalysis,
  version: StoredVideoAiVersion,
  assetShareTokens: ReadonlyMap<string, string>
): VideoAiTimeline {
  const ctx = planContext(row, analysis, null);
  const edl = version.edl;
  const timeline = buildTimeline({
    unitIds: edl.segments.map((s) => s.unitId),
    units: ctx.units,
    clipDurations: new Map(analysis.clips.map((c) => [c.clipId, c.duration])),
  });
  const clipsById = new Map(analysis.clips.map((c) => [c.clipId, c]));
  // A manual framing choice wins: the derived track only fills in what the person left alone.
  const pieces = timeline.pieces.map((piece) => {
    const segment = edl.segments[piece.segmentIndex];
    const clip = clipsById.get(piece.clipId);
    if (!clip || segment.framingManual === true) return piece;
    const source =
      clip.width !== null && clip.height !== null
        ? { width: clip.width, height: clip.height }
        : null;
    const crop = deriveCrop({
      track: clip.faces,
      source,
      format: edl.format,
      piece,
      sceneCuts: clip.detectors.sceneCuts,
      zoom: segment.zoom,
    });
    const faceBox = faceBoxFor({
      track: clip.faces,
      source,
      format: edl.format,
      piece,
      crop,
    });
    return {
      ...piece,
      ...(crop ? { crop } : {}),
      ...(faceBox ? { faceBox } : {}),
    };
  });
  const fixes = edl.captionFixes ?? [];
  const inputById = new Map(row.inputs.map((i) => [i.id, i]));

  return {
    projectId: row.id,
    version: version.version,
    locale: row.locale,
    edl: withTitleLines(edl),
    duration: timeline.duration,
    pieces,
    // A word corrected away is not shown anywhere, so it is not in the list.
    words: timeline.words.flatMap((w) => {
      const unitId = edl.segments[w.segmentIndex].unitId;
      const text = captionWordText(fixes, unitId, w.start, w.word);
      return text
        ? [
            {
              text,
              outStart: w.outStart,
              outEnd: w.outEnd,
              segmentIndex: w.segmentIndex,
              unitId,
            },
          ]
        : [];
    }),
    clips: analysis.clips.map((c) => ({
      id: c.clipId,
      role: c.role,
      shareToken: c.proxyShareToken,
      duration: c.duration,
      width: c.width ?? null,
      height: c.height ?? null,
    })),
    assets: analysis.assets.map((a) => {
      const input = inputById.get(a.id);
      return {
        id: a.id,
        kind: a.kind,
        title: input?.title ?? a.id,
        shareToken: input ? (assetShareTokens.get(input.mediaId) ?? null) : null,
        durationSeconds: a.durationSeconds,
      };
    }),
    person: row.brief.person ? { name: row.brief.person.name, role: row.brief.person.role } : null,
    layout: VIDEO_AI_LAYOUT,
  };
}
