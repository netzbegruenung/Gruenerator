/**
 * Contact sheets: still frames of a clip in a 3×3 grid, one image per model
 * call. One image per call is the path measured on Gemma 31B (several images
 * per turn are unverified, gemmaHosts.ts); on two sheets it read shot size,
 * person count, horizontal position and burned-in text 9/9, at about 530
 * prompt tokens and 3–4 s per sheet (spike 2026-11-10, section 3).
 */

import sharp from 'sharp';

import { createLogger } from '../../utils/logger.js';
import { ffmpegPool } from '../subtitler/ffmpegPool.js';
import { ffprobe, spawnFfmpeg } from '../subtitler/ffmpegWrapper.js';

import { FFMPEG_LIMITS_MS, settleWithin } from './ffmpegAnalysis.js';

const log = createLogger('videoAiContactSheet');

export const CELLS_PER_SHEET = 9;
const GRID = 3;
const CELL_WIDTH = 512;
/** Base interval; longer clips spread MAX_SAMPLES evenly instead. */
const SAMPLE_INTERVAL_SECONDS = 3;
/** 5 sheets per clip at most: the position of a speaker rarely changes. */
export const MAX_SAMPLES_PER_CLIP = 45;
/** A scene cut closer than this to a grid sample replaces it. */
const MERGE_SECONDS = 1;
/** No sample this close to the end: there may be no frame left to decode. */
const END_MARGIN_SECONDS = 0.05;

export interface ContactSheet {
  /** Sample time of each cell, in reading order. */
  times: number[];
  jpeg: Buffer;
}

/**
 * Length of the picture, not of the file: a phone clip's sound can outlast its
 * last frame, and sampling there returns nothing.
 */
export async function videoStreamSeconds(path: string, containerSeconds: number): Promise<number> {
  const { streams } = await ffprobe(path);
  const seconds = Number(streams.find((s) => s.codec_type === 'video')?.duration);
  return Number.isFinite(seconds) && seconds > 0
    ? Math.min(seconds, containerSeconds)
    : containerSeconds;
}

/**
 * Scene cuts first (a new shot is worth a look), then a regular grid filling
 * the gaps. Frames 0.1 s after a cut, not on it: the cut frame is often a
 * blend of both shots.
 */
export function sampleTimes(duration: number, sceneCuts: readonly number[]): number[] {
  const interval = Math.max(SAMPLE_INTERVAL_SECONDS, duration / MAX_SAMPLES_PER_CLIP);
  const times = sceneCuts.map((c) => Math.min(c + 0.1, duration - END_MARGIN_SECONDS));
  for (let t = Math.min(0.5, duration / 2); t < duration; t += interval) {
    if (!times.some((s) => Math.abs(s - t) < MERGE_SECONDS)) times.push(t);
  }
  return times
    .filter((t) => t >= 0 && t <= duration - END_MARGIN_SECONDS)
    .sort((a, b) => a - b)
    .slice(0, MAX_SAMPLES_PER_CLIP)
    .map((t) => Math.round(t * 100) / 100);
}

export function grabFrame(path: string, t: number): Promise<Buffer> {
  return ffmpegPool.run(() => {
    const proc = spawnFfmpeg([
      '-hide_banner',
      '-loglevel',
      'error',
      '-ss',
      String(t),
      '-i',
      path,
      '-frames:v',
      '1',
      '-vf',
      `scale=${CELL_WIDTH}:-2`,
      '-f',
      'image2pipe',
      '-vcodec',
      'mjpeg',
      '-',
    ]);
    return settleWithin<Buffer>(
      proc,
      FFMPEG_LIMITS_MS.frame,
      'video-ai-frame',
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
          else reject(new Error(`frame at ${t}s failed (${code}): ${stderr.slice(-300)}`));
        });
      }
    );
  }, 'video-ai-frame');
}

/** Frames in rows of three, every cell in the shape of the first one. */
export async function composeGrid(frames: readonly Buffer[]): Promise<Buffer> {
  const meta = await sharp(frames[0]).metadata();
  const cellHeight = Math.round(
    ((meta.height ?? CELL_WIDTH) / (meta.width ?? CELL_WIDTH)) * CELL_WIDTH
  );
  const background = { r: 0, g: 0, b: 0 };
  return sharp({
    create: {
      width: CELL_WIDTH * GRID,
      height: cellHeight * Math.ceil(frames.length / GRID),
      channels: 3,
      background,
    },
  })
    .composite(
      await Promise.all(
        frames.map(async (frame, k) => ({
          input: await sharp(frame)
            .resize(CELL_WIDTH, cellHeight, { fit: 'contain', background })
            .toBuffer(),
          left: (k % GRID) * CELL_WIDTH,
          top: Math.floor(k / GRID) * cellHeight,
        }))
      )
    )
    .jpeg({ quality: 80 })
    .toBuffer();
}

/**
 * A sample without a frame is left out: `times` and the grid are built from the
 * same surviving frames, so every cell keeps its time. Only a clip without any
 * frame is an error.
 */
export async function buildContactSheets(
  path: string,
  times: readonly number[]
): Promise<ContactSheet[]> {
  const sheets: ContactSheet[] = [];
  let failure: Error | null = null;
  for (let i = 0; i < times.length; i += CELLS_PER_SHEET) {
    const wanted = times.slice(i, i + CELLS_PER_SHEET);
    const grabbed = await Promise.allSettled(wanted.map((t) => grabFrame(path, t)));
    const chunk: number[] = [];
    const frames: Buffer[] = [];
    grabbed.forEach((result, k) => {
      if (result.status === 'fulfilled') {
        chunk.push(wanted[k]);
        frames.push(result.value);
      } else {
        failure = result.reason as Error;
        log.warn(failure.message);
      }
    });
    if (frames.length === 0) continue;
    sheets.push({ times: chunk, jpeg: await composeGrid(frames) });
  }
  if (sheets.length === 0 && failure) throw failure;
  return sheets;
}
