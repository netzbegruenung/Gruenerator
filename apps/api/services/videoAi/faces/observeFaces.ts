/**
 * Face track of one clip: a sample per second, each with the reliable, frontal-or-not faces of
 * the frame and how much their mouths moved over the next quarter second. One ffmpeg run at four
 * frames per second feeds it; frame 4k is A (detected), frame 4k+1 is B (mouth motion only).
 */
import { spawn } from 'child_process';

import { createLogger } from '../../../utils/logger.js';
import { ffmpegPool } from '../../subtitler/ffmpegPool.js';
import { ffmpegPath } from '../../subtitler/ffmpegWrapper.js';
import { FFMPEG_LIMITS_MS, settleWithin } from '../ffmpegAnalysis.js';

import { isFrontal, isSignWindow, mouthMotion, reliableBox } from './faceRules.js';
import { type BgrFrame, loadYunet } from './yunet.js';

const log = createLogger('videoAi:faces');

const LONG_SIDE = 640;
const SAMPLE_FPS = 4;
/** Seconds between the two frames of one sample. */
const PAIR_GAP = 1 / SAMPLE_FPS;
/** Seconds kept clear of a scene cut (transition frames lie). */
const CUT_MARGIN = 0.3;

export interface FaceSample {
  t: number;
  faces: {
    cx: number;
    cy: number;
    w: number;
    h: number;
    score: number;
    motion: number;
    frontal: boolean;
  }[];
}

export interface FaceTrack {
  version: 1;
  samples: FaceSample[];
}

/** Frame 4k is the detected one, 4k+1 its mouth-motion partner. */
export function pairFrames(frameIndex: number): 'A' | 'B' | null {
  const r = frameIndex % SAMPLE_FPS;
  return r === 0 ? 'A' : r === 1 ? 'B' : null;
}

/** Cuts whole frames of a fixed byte size out of chunks of any size. */
export class FrameSplitter {
  private pending: Buffer[] = [];
  private held = 0;

  /** Bytes of an incomplete frame still waiting for the rest. */
  get leftover(): number {
    return this.held;
  }

  constructor(private readonly frameBytes: number) {}

  push(chunk: Buffer): Buffer[] {
    this.pending.push(chunk);
    this.held += chunk.length;
    const frames: Buffer[] = [];
    if (this.held >= this.frameBytes) {
      let all = Buffer.concat(this.pending);
      while (all.length >= this.frameBytes) {
        frames.push(all.subarray(0, this.frameBytes));
        all = all.subarray(this.frameBytes);
      }
      this.pending = all.length ? [all] : [];
      this.held = all.length;
    }
    return frames;
  }
}

/** Output size of `scale=640:-2` / `scale=-2:640`: long side 640, the other even (ffmpeg's -2). */
export function scaledSize(width: number, height: number): { width: number; height: number } {
  const even = (v: number) => Math.max(2, Math.round(v / 2) * 2);
  return width >= height
    ? { width: LONG_SIDE, height: even((LONG_SIDE * height) / width) }
    : { width: even((LONG_SIDE * width) / height), height: LONG_SIDE };
}

function lumaOf(bgr: Uint8Array): Uint8Array {
  const grey = new Uint8Array(bgr.length / 3);
  for (let i = 0, p = 0; i < grey.length; i++, p += 3) {
    grey[i] = Math.round(0.114 * bgr[p] + 0.587 * bgr[p + 1] + 0.299 * bgr[p + 2]);
  }
  return grey;
}

function touchesCut(t: number, sceneCuts: readonly number[]): boolean {
  return sceneCuts.some((c) => c >= t - CUT_MARGIN && c <= t + PAIR_GAP + CUT_MARGIN);
}

export async function observeFaces(
  path: string,
  opts: {
    duration: number;
    sceneCuts: readonly number[];
    width: number;
    height: number;
  }
): Promise<FaceTrack | null> {
  try {
    if (!(opts.width > 0) || !(opts.height > 0)) {
      throw new Error(`no usable frame size (${opts.width}x${opts.height})`);
    }
    const detector = await loadYunet();
    if (!detector) return null;
    const size = scaledSize(opts.width, opts.height);
    const frameBytes = size.width * size.height * 3;
    const scale = opts.width >= opts.height ? `scale=${LONG_SIDE}:-2` : `scale=-2:${LONG_SIDE}`;
    const samples: FaceSample[] = [];
    let droppedSign = 0;

    const sample = async (t: number, a: BgrFrame, b: BgrFrame): Promise<void> => {
      const found = await detector.detect(a);
      const faces: FaceSample['faces'] = [];
      let greyA: Uint8Array | null = null;
      let greyB: Uint8Array | null = null;
      for (const face of found) {
        if (!reliableBox(face, size.width)) continue;
        const box = {
          cx: (face.x + face.w / 2) / size.width,
          cy: (face.y + face.h / 2) / size.height,
          w: face.w / size.width,
          h: face.h / size.height,
        };
        if (isSignWindow(box)) {
          droppedSign++;
          continue;
        }
        greyA ??= lumaOf(a.data);
        greyB ??= lumaOf(b.data);
        faces.push({
          ...box,
          score: face.score,
          motion: mouthMotion(face, greyA, greyB, size.width, size.height),
          frontal: isFrontal(face),
        });
      }
      samples.push({ t, faces });
    };

    await ffmpegPool.run(() => {
      const proc = spawn(ffmpegPath, [
        '-hide_banner',
        '-loglevel',
        'error',
        '-threads',
        '2',
        '-i',
        path,
        '-an',
        '-vf',
        `fps=${SAMPLE_FPS},${scale},format=bgr24`,
        '-f',
        'rawvideo',
        '-',
      ]);
      return settleWithin<void>(
        proc,
        FFMPEG_LIMITS_MS.pass,
        'video-ai-faces',
        (resolve, reject) => {
          let stderr = '';
          proc.stderr.on('data', (c: Buffer) => {
            stderr += c.toString();
          });
          proc.on('error', reject);
          const splitter = new FrameSplitter(frameBytes);
          let index = 0;
          let held: BgrFrame | null = null;
          const work = (async () => {
            for await (const chunk of proc.stdout) {
              for (const raw of splitter.push(chunk as Buffer)) {
                const kind = pairFrames(index);
                const frame: BgrFrame = { data: raw, width: size.width, height: size.height };
                if (kind === 'A') held = frame;
                else if (kind === 'B' && held) {
                  const t = (index - 1) / SAMPLE_FPS;
                  if (t < opts.duration && !touchesCut(t, opts.sceneCuts))
                    await sample(t, held, frame);
                  held = null;
                }
                index++;
              }
            }
          })();
          proc.on('close', (code) => {
            work.then(
              () => {
                if (code !== 0) {
                  reject(new Error(`ffmpeg faces exited with ${code}: ${stderr.slice(-300)}`));
                } else if (splitter.leftover !== 0) {
                  reject(
                    new Error(
                      `frame size mismatch: ${splitter.leftover} stray bytes after ${index} frames of ${frameBytes}`
                    )
                  );
                } else resolve();
              },
              (error: unknown) => {
                proc.kill('SIGKILL');
                reject(error instanceof Error ? error : new Error(String(error)));
              }
            );
          });
          work.catch((error: unknown) => {
            proc.kill('SIGKILL');
            reject(error instanceof Error ? error : new Error(String(error)));
          });
        }
      );
    }, 'video-ai-faces');

    log.info(
      `[video-ai] faces: ${samples.length} samples, ${samples.reduce((n, s) => n + s.faces.length, 0)} faces, ${droppedSign} sign-window boxes dropped`
    );
    return { version: 1, samples };
  } catch (error) {
    log.warn(`[video-ai] faces skipped: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}
