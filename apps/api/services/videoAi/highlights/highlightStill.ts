/**
 * The still frame of a highlight card: one JPEG from the proposal's time range,
 * cut from the clip's proxy (the working copy in the Mediathek share store).
 */
import { spawn } from 'child_process';

import { videoAiHighlightSchema } from '@gruenerator/contracts';

import { getSharedMediaService } from '../../sharedMediaService.js';
import { ffmpegPool } from '../../subtitler/ffmpegPool.js';
import { ffmpegPath } from '../../subtitler/ffmpegWrapper.js';
import { FFMPEG_LIMITS_MS, settleWithin } from '../ffmpegAnalysis.js';

import type { ProjectRow } from '../projectRepository.js';

const STILL_HEIGHT = 640;
/** The frame sits this far into the range at most: past the opening, before the end. */
const MAX_OFFSET_SECONDS = 3;

export function stillArgs(input: string, seconds: number): string[] {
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
    `scale=-2:${STILL_HEIGHT}`,
    '-f',
    'image2pipe',
    '-vcodec',
    'mjpeg',
    '-q:v',
    '5',
    'pipe:1',
  ];
}

export function extractStill(input: string, seconds: number): Promise<Buffer> {
  return ffmpegPool.run(() => {
    const proc = spawn(ffmpegPath, stillArgs(input, seconds));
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

/** Where to cut the still from: the proxy file and the second in it. Null = nothing to show. */
export function resolveStillSource(
  row: { highlights: unknown; analysis: ProjectRow['analysis'] },
  highlightId: string,
  mediaFilePath: (relative: string) => string | null = (rel) =>
    getSharedMediaService().getMediaFilePath(rel)
): { path: string; seconds: number } | null {
  const parsed = videoAiHighlightSchema.array().safeParse(row.highlights);
  if (!parsed.success) return null;
  const highlight = parsed.data.find((h) => h.id === highlightId);
  if (!highlight) return null;
  const clipId = highlight.fromUnit.split('.')[0];
  const clip = row.analysis?.clips.find((c) => c.clipId === clipId);
  if (!clip) return null;
  const path = mediaFilePath(`${clip.proxyShareToken}/media.mp4`);
  if (!path) return null;
  const seconds =
    highlight.start + Math.min(MAX_OFFSET_SECONDS, (highlight.end - highlight.start) / 2);
  return { path, seconds };
}
