/**
 * The working copy every later step reads: H.264 at 30 fps constant frame
 * rate, longest side at most 1920 px, rotation applied, sound levelled. One pass solves HEVC from phones, variable frame rate (which
 * drifts out of sync once cut) and 4K load in the browser editor. Measured on
 * the M5: about ten times realtime.
 *
 * No denoiser: `afftdn=nf=-25` treated everything below -25 dB as noise and ate
 * the quieter half of the voice (19 % of 20-ms speech frames lost more than 6 dB
 * on a talk-show clip, 08.12.2026). It is the render's sound too.
 *
 * Loudness is normalised in one pass (dynamic `loudnorm`), not two: the second
 * pass would decode the clip once more for a difference nobody hears in speech.
 */
import { spawn } from 'child_process';

import { ffmpegPool } from '../subtitler/ffmpegPool.js';
import { ffmpegPath } from '../subtitler/ffmpegWrapper.js';

import { FFMPEG_LIMITS_MS, runCapture, settleWithin } from './ffmpegAnalysis.js';

export const PROXY_MAX_SIDE = 1920;
export const PROXY_FPS = 30;
/** Streaming loudness for social video. */
export const PROXY_LUFS = -14;

export function proxyArgs(input: string, output: string): string[] {
  const side = PROXY_MAX_SIDE;
  return [
    '-y',
    '-i',
    input,
    '-vf',
    `scale=w='if(gte(iw,ih),min(${side},iw),-2)':h='if(gte(iw,ih),-2,min(${side},ih))',` +
      `fps=${PROXY_FPS},format=yuv420p`,
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '21',
    // A keyframe every second keeps seeking in the browser editor cheap.
    '-g',
    String(PROXY_FPS),
    '-af',
    `highpass=f=80,loudnorm=I=${PROXY_LUFS}:TP=-1.5:LRA=11`,
    '-c:a',
    'aac',
    '-b:a',
    '160k',
    '-ar',
    '48000',
    '-movflags',
    '+faststart',
    output,
  ];
}

export async function transcodeProxy(input: string, output: string): Promise<void> {
  await runCapture(proxyArgs(input, output), 'video-ai-proxy', FFMPEG_LIMITS_MS.pass);
}

/** Mono MP3 for the transcription: small enough for one upload of fifteen minutes. */
export function speechAudio(input: string): Promise<Buffer> {
  return ffmpegPool.run(() => {
    const proc = spawn(ffmpegPath, [
      '-hide_banner',
      '-loglevel',
      'error',
      '-i',
      input,
      '-vn',
      '-ac',
      '1',
      '-ar',
      '16000',
      '-c:a',
      'libmp3lame',
      '-b:a',
      '64k',
      '-f',
      'mp3',
      '-',
    ]);
    return settleWithin<Buffer>(
      proc,
      FFMPEG_LIMITS_MS.speechAudio,
      'video-ai-speech',
      (resolve, reject) => {
        const chunks: Buffer[] = [];
        let stderr = '';
        proc.stdout.on('data', (c: Buffer) => chunks.push(c));
        proc.stderr.on('data', (c: Buffer) => {
          stderr += c.toString();
        });
        proc.on('error', reject);
        proc.on('close', (code) => {
          const audio = Buffer.concat(chunks);
          if (code === 0 && audio.length > 0) resolve(audio);
          else reject(new Error(`speech audio failed (${code}): ${stderr.slice(-300)}`));
        });
      }
    );
  }, 'video-ai-speech');
}
