/**
 * FFmpeg Wrapper
 *
 * Custom FFmpeg command builder replacing fluent-ffmpeg.
 */

import { type ChildProcessWithoutNullStreams, spawn } from 'child_process';
import { availableParallelism, setPriority } from 'os';

import ffprobeInstaller from '@ffprobe-installer/ffprobe';
import ffmpegStatic from 'ffmpeg-static';

import { createLogger } from '../../utils/logger.js';

import { ffmpegPool } from './ffmpegPool.js';

// ffmpeg-static ships a CJS `module.exports = path` but declares an ESM `export default`;
// under NodeNext the default import types as the module namespace, so bridge at the boundary.
const ffmpegStaticPath = ffmpegStatic as unknown as string | null;

export const ffmpegPath: string = ffmpegStaticPath ?? '/usr/bin/ffmpeg';
export const ffprobePath: string = ffprobeInstaller.path ?? '/usr/bin/ffprobe';

/**
 * ffmpeg runs inside the API container, which has no CPU limit, next to the
 * request-serving Node workers. Without `-threads` every x264 encode starts
 * ~1.5 threads per host core however many encodes the pool runs at once.
 * The encodes running in this worker share its cores; a lone export keeps
 * them all. The lower priority makes the kernel serve requests first.
 */
const FFMPEG_NICE = 10;

export function encoderThreads(
  running: number = ffmpegPool.getStatus().running,
  cores: number = availableParallelism()
): number {
  return Math.max(2, Math.floor(cores / Math.max(1, running)));
}

/** Adds `-threads` as an option of the output (the last argument) unless the call sets it. */
export function withThreadLimit(args: string[], threads?: number): string[] {
  if (args.includes('-threads') || args.length === 0) return args;
  const count = threads ?? encoderThreads();
  return [...args.slice(0, -1), '-threads', String(count), args[args.length - 1]];
}

/** The one way to start ffmpeg: thread-capped and below the API's priority. */
export function spawnFfmpeg(args: string[]): ChildProcessWithoutNullStreams {
  const proc = spawn(ffmpegPath, withThreadLimit(args));
  if (proc.pid !== undefined) {
    try {
      setPriority(proc.pid, FFMPEG_NICE);
    } catch (err) {
      // The process may already have exited; priority is an optimisation, never a failure.
      log.debug(`setPriority failed for ffmpeg ${proc.pid}: ${String(err)}`);
    }
  }
  return proc;
}

const log = createLogger('ffmpeg-wrapper');

type EventType = 'start' | 'progress' | 'error' | 'end';

interface FFmpegProgress {
  time: number;
  timemark: string;
  frame: number | null;
  fps: number | null;
  bitrate: number | null;
  percent: number | null;
}

interface FFprobeStream {
  codec_type: string;
  codec_name?: string;
  width?: number;
  height?: number;
  duration?: string;
  r_frame_rate?: string;
  display_aspect_ratio?: string;
  sample_aspect_ratio?: string;
  pix_fmt?: string;
  profile?: string;
  level?: number;
  bit_rate?: string;
  rotation?: string | number;
  tags?: { rotate?: string };
  side_data_list?: Array<{ side_data_type?: string; displaymatrix?: string; rotation?: number }>;
}

interface FFprobeFormat {
  duration?: string;
  bit_rate?: string;
  [key: string]: unknown;
}

interface FFprobeMetadata {
  streams: FFprobeStream[];
  format: FFprobeFormat;
}

class FFmpegCommand {
  private inputs: string[] = [];
  private inputOpts: string[] = [];
  private outputOpts: string[] = [];
  private filters: string[] = [];
  private duration: number | null = null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private listeners: Record<EventType, Array<(...args: any[]) => void>> = {
    start: [],
    progress: [],
    error: [],
    end: [],
  };

  constructor(input?: string) {
    if (input) {
      this.inputs.push(input);
    }
  }

  input(inputPath: string): this {
    this.inputs.push(inputPath);
    return this;
  }

  inputOptions(opts: string | string[]): this {
    if (Array.isArray(opts)) {
      this.inputOpts.push(...opts);
    } else {
      this.inputOpts.push(opts);
    }
    return this;
  }

  outputOptions(opts: string | string[]): this {
    if (Array.isArray(opts)) {
      this.outputOpts.push(...opts);
    } else {
      this.outputOpts.push(opts);
    }
    return this;
  }

  videoFilters(filters: string | string[]): this {
    if (Array.isArray(filters)) {
      this.filters.push(...filters);
    } else {
      this.filters.push(filters);
    }
    return this;
  }

  setDuration(duration: number): this {
    this.duration = duration;
    return this;
  }

  on(event: 'start', callback: (commandLine: string) => void | Promise<void>): this;
  on(
    event: 'progress',
    callback: (progress: { percent?: number; timemark?: string }) => void | Promise<void>
  ): this;
  on(event: 'error', callback: (err: Error) => void | Promise<void>): this;
  on(event: 'end', callback: () => void | Promise<void>): this;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  on(event: EventType, callback: (...args: any[]) => void): this {
    if (this.listeners[event]) {
      this.listeners[event].push(callback);
    }
    return this;
  }

  private emit(event: EventType, ...args: unknown[]): void {
    for (const cb of this.listeners[event]) {
      try {
        cb(...args);
      } catch (e: unknown) {
        log.warn(`Error in ${event} listener:`, e instanceof Error ? e.message : String(e));
      }
    }
  }

  private buildArgs(output: string): string[] {
    const args: string[] = [];
    args.push(...this.inputOpts);
    for (const input of this.inputs) {
      args.push('-i', input);
    }
    if (this.filters.length > 0) {
      args.push('-vf', this.filters.join(','));
    }
    args.push(...this.outputOpts);
    args.push(output);
    return args;
  }

  private parseProgress(data: string): FFmpegProgress | null {
    const timeMatch = data.match(/time=(\d+):(\d+):(\d+\.?\d*)/);
    if (!timeMatch) return null;

    const hours = parseInt(timeMatch[1], 10);
    const minutes = parseInt(timeMatch[2], 10);
    const seconds = parseFloat(timeMatch[3]);
    const currentTime = hours * 3600 + minutes * 60 + seconds;

    const frameMatch = data.match(/frame=\s*(\d+)/);
    const fpsMatch = data.match(/fps=\s*([\d.]+)/);
    const bitrateMatch = data.match(/bitrate=\s*([\d.]+)/);

    const progress: FFmpegProgress = {
      time: currentTime,
      timemark: `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${seconds.toFixed(2).padStart(5, '0')}`,
      frame: frameMatch ? parseInt(frameMatch[1], 10) : null,
      fps: fpsMatch ? parseFloat(fpsMatch[1]) : null,
      bitrate: bitrateMatch ? parseFloat(bitrateMatch[1]) : null,
      percent: null,
    };

    if (this.duration && this.duration > 0) {
      progress.percent = Math.min(100, (currentTime / this.duration) * 100);
    }

    return progress;
  }

  save(output: string): this {
    const args = this.buildArgs(output);
    const commandLine = `${ffmpegPath} ${args.join(' ')}`;

    this.emit('start', commandLine);

    const proc = spawnFfmpeg(args);
    let stderr = '';

    proc.stderr.on('data', (chunk: Buffer) => {
      const data = chunk.toString();
      stderr += data;
      const progress = this.parseProgress(data);
      if (progress) {
        this.emit('progress', progress);
      }
    });

    proc.on('close', (code: number | null) => {
      if (code === 0) {
        this.emit('end');
      } else {
        const errorLines = stderr.split('\n').slice(-10).join('\n');
        const error = new Error(`FFmpeg exited with code ${code}: ${errorLines}`) as Error & {
          code: number | null;
          stderr: string;
        };
        error.code = code;
        error.stderr = stderr;
        this.emit('error', error);
      }
    });

    proc.on('error', (err: Error) => {
      this.emit('error', err);
    });

    return this;
  }
}

async function ffprobe(inputPath: string): Promise<FFprobeMetadata> {
  return new Promise((resolve, reject) => {
    const args = [
      '-v',
      'quiet',
      '-print_format',
      'json',
      '-show_format',
      '-show_streams',
      inputPath,
    ];
    const proc = spawn(ffprobePath, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';

    proc.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    proc.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });

    proc.on('close', (code: number | null) => {
      if (code === 0) {
        try {
          resolve(JSON.parse(stdout) as FFprobeMetadata);
        } catch (e: unknown) {
          reject(
            new Error(
              `Failed to parse ffprobe output: ${e instanceof Error ? e.message : String(e)}`
            )
          );
        }
      } else {
        reject(new Error(`ffprobe exited with code ${code}: ${stderr}`));
      }
    });

    proc.on('error', reject);
  });
}

interface FFmpegFactory {
  (input?: string): FFmpegCommand;
  ffprobe: (
    inputPath: string,
    callback: (err: Error | null, metadata?: FFprobeMetadata) => void
  ) => void;
  setFfmpegPath: () => void;
  setFfprobePath: () => void;
}

const ffmpeg: FFmpegFactory = Object.assign((input?: string) => new FFmpegCommand(input), {
  ffprobe: (
    inputPath: string,
    callback: (err: Error | null, metadata?: FFprobeMetadata) => void
  ) => {
    ffprobe(inputPath)
      .then((metadata) => callback(null, metadata))
      .catch((err: unknown) => callback(err instanceof Error ? err : new Error(String(err))));
  },
  setFfmpegPath: () => {},
  setFfprobePath: () => {},
});

function normalizeRotation(stream: FFprobeStream): number {
  const raw =
    stream.rotation ??
    stream.tags?.rotate ??
    stream.side_data_list?.find((s) => s.rotation !== undefined)?.rotation ??
    0;
  const degrees = typeof raw === 'string' ? parseInt(raw, 10) : raw;
  if (isNaN(degrees)) return 0;
  return ((degrees % 360) + 360) % 360;
}

export { FFmpegCommand, ffprobe, ffmpeg, normalizeRotation };
export type { FFmpegProgress, FFprobeMetadata, FFprobeStream, FFprobeFormat };
