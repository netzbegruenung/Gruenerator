/**
 * The still frame of a highlight card: one JPEG from the proposal's time range,
 * cut from the clip's proxy (the working copy in the Mediathek share store).
 */

import { type VideoAiHighlight, videoAiHighlightSchema } from '@gruenerator/contracts';

import { getSharedMediaService } from '../../sharedMediaService.js';
import { ffmpegPool } from '../../subtitler/ffmpegPool.js';
import { spawnFfmpeg } from '../../subtitler/ffmpegWrapper.js';
import { type FaceTrack } from '../faces/observeFaces.js';
import { FFMPEG_LIMITS_MS, settleWithin } from '../ffmpegAnalysis.js';
import { clipUnits } from '../projectTypes.js';

import type { ProjectRow } from '../projectRepository.js';

const STILL_HEIGHT = 640;
/** The frame sits this far into the range at most: past the opening, before the end. */
const MAX_OFFSET_SECONDS = 3;

/** A face sample further than this from the still's time does not place the crop. */
const FACE_WINDOW_SECONDS = 2;

/**
 * Horizontal centre (0–1) of the largest face sampled near `seconds`, or null.
 * The card is 9:16; a plain centre crop of a stage shot showed the lectern and
 * cut off the speaker.
 */
export function faceCenterAt(track: FaceTrack | null | undefined, seconds: number): number | null {
  let best: { cx: number; area: number; dt: number } | null = null;
  for (const sample of track?.samples ?? []) {
    const dt = Math.abs(sample.t - seconds);
    if (dt > FACE_WINDOW_SECONDS) continue;
    for (const f of sample.faces) {
      const area = f.w * f.h;
      if (!best || dt < best.dt || (dt === best.dt && area > best.area)) {
        best = { cx: f.cx, area, dt };
      }
    }
  }
  return best?.cx ?? null;
}

export function stillArgs(input: string, seconds: number, centerX: number | null = null): string[] {
  // 9:16 window around the face (or the middle), clamped to the frame.
  const x = centerX ?? 0.5;
  const crop = `crop='min(iw,ih*9/16)':ih:'max(0,min(iw-ow,iw*${x.toFixed(4)}-ow/2))':0`;
  return [
    '-hide_banner',
    '-loglevel',
    'error',
    '-ss',
    String(seconds),
    '-i',
    input,
    '-frames:v',
    '1',
    '-vf',
    `${crop},scale=-2:${STILL_HEIGHT}`,
    '-f',
    'image2pipe',
    '-vcodec',
    'mjpeg',
    '-q:v',
    '5',
    'pipe:1',
  ];
}

export function extractStill(
  input: string,
  seconds: number,
  centerX: number | null = null
): Promise<Buffer> {
  return ffmpegPool.run(() => {
    const proc = spawnFfmpeg(stillArgs(input, seconds, centerX));
    return settleWithin<Buffer>(
      proc,
      FFMPEG_LIMITS_MS.frame,
      'video-ai-highlight-still',
      (resolve, reject) => {
        const chunks: Buffer[] = [];
        let stderr = '';
        proc.stdout.on('data', (c: Buffer) => chunks.push(c));
        proc.stderr.on('data', (c: Buffer) => {
          stderr += c.toString();
        });
        proc.on('error', reject);
        proc.on('close', (code) => {
          const frame = Buffer.concat(chunks);
          if (code === 0 && frame.length > 0) resolve(frame);
          else reject(new Error(`still at ${seconds}s failed (${code}): ${stderr.slice(-300)}`));
        });
      }
    );
  }, 'video-ai-highlight-still');
}

type HighlightSourceRow = { highlights: unknown; analysis: ProjectRow['analysis'] };

const clipOf = (analysis: ProjectRow['analysis'], h: Pick<VideoAiHighlight, 'fromUnit'>) =>
  analysis?.clips.find((c) => c.clipId === h.fromUnit.split('.')[0]) ?? null;

/** The proposal and the analysed clip it was cut from; null when either is gone. */
function locateHighlight(row: HighlightSourceRow, highlightId: string) {
  const parsed = videoAiHighlightSchema.array().safeParse(row.highlights);
  if (!parsed.success) return null;
  const highlight = parsed.data.find((h) => h.id === highlightId);
  const clip = highlight ? clipOf(row.analysis, highlight) : null;
  return highlight && clip ? { highlight, clip } : null;
}

/** The second the still shows: a little into the range, never past its middle. */
export const stillSecondsOf = (h: Pick<VideoAiHighlight, 'start' | 'end'>) =>
  h.start + Math.min(MAX_OFFSET_SECONDS, (h.end - h.start) / 2);

/** Where to cut the still from: the proxy file and the second in it. Null = nothing to show. */
export function resolveStillSource(
  row: HighlightSourceRow,
  highlightId: string,
  mediaFilePath: (relative: string) => string | null = (rel) =>
    getSharedMediaService().getMediaFilePath(rel)
): { path: string; seconds: number; centerX: number | null } | null {
  const found = locateHighlight(row, highlightId);
  if (!found) return null;
  const path = mediaFilePath(`${found.clip.proxyShareToken}/media.mp4`);
  if (!path) return null;
  const seconds = stillSecondsOf(found.highlight);
  return { path, seconds, centerX: faceCenterAt(found.clip.faces, seconds) };
}

/**
 * The face centre the still is cropped around, for the card's hover video to
 * sit on the same person. Null = the middle.
 */
export function highlightFocusX(
  analysis: ProjectRow['analysis'],
  highlight: Pick<VideoAiHighlight, 'fromUnit' | 'start' | 'end'>
): number | null {
  const clip = clipOf(analysis, highlight);
  return clip ? faceCenterAt(clip.faces, stillSecondsOf(highlight)) : null;
}

/**
 * The share token of the proxy a highlight plays from on hover. The card asks
 * for it through a redirect, so the token never sits in the project DTO.
 */
export function resolvePreviewToken(row: HighlightSourceRow, highlightId: string): string | null {
  return locateHighlight(row, highlightId)?.clip.proxyShareToken ?? null;
}

/**
 * The still of a sentence (`c1.s3`) or of a whole clip (`c1`), for the scene
 * cards and the clip list. Null = nothing to show.
 */
export function resolveMaterialStill(
  analysis: ProjectRow['analysis'],
  ref: string,
  mediaFilePath: (relative: string) => string | null = (rel) =>
    getSharedMediaService().getMediaFilePath(rel)
): { path: string; seconds: number; centerX: number | null } | null {
  const clip = analysis?.clips.find((c) => c.clipId === ref.split('.')[0]);
  if (!clip) return null;
  const range = ref.includes('.')
    ? clipUnits(clip).find((u) => u.id === ref)
    : { start: 0, end: clip.duration };
  const path = range ? mediaFilePath(`${clip.proxyShareToken}/media.mp4`) : null;
  if (!range || !path) return null;
  const seconds = range.start + Math.min(1, (range.end - range.start) / 2);
  return { path, seconds, centerX: faceCenterAt(clip.faces, seconds) };
}
