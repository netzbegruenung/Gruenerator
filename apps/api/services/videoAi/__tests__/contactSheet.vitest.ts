import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { ffmpegPath } from '../../subtitler/ffmpegWrapper.js';
import { buildContactSheets, sampleTimes, videoStreamSeconds } from '../contactSheet.js';

// The shape of IMG_5776: the sound outlasts the picture (3.5 s of video, 4 s of audio).
let dir = '';
let clip = '';

beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'video-ai-sheet-'));
  clip = path.join(dir, 'short.mp4');
  execFileSync(ffmpegPath, [
    ...['-hide_banner', '-loglevel', 'error'],
    ...['-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=30:duration=3.5'],
    ...['-f', 'lavfi', '-i', 'sine=frequency=440:duration=4'],
    ...['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', clip],
  ]);
});

afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('a clip whose sound outlasts its picture', () => {
  it('reads the length of the video stream', async () => {
    expect(await videoStreamSeconds(clip, 4)).toBeCloseTo(3.5, 2);
  });

  it('never samples at the very end', () => {
    expect(sampleTimes(3.501, [])).toEqual([0.5]);
    expect(sampleTimes(3.501, [3.48])).toEqual([0.5, 3.45]);
  });

  it('skips a missing frame and keeps the other cells at their times', async () => {
    const sheets = await buildContactSheets(clip, [0.5, 3.9, 1.5]);
    expect(sheets.map((s) => s.times)).toEqual([[0.5, 1.5]]);
  });

  it('drops a sheet without any frame, but fails when the whole clip has none', async () => {
    const times = [0.1, 0.3, 0.5, 0.7, 0.9, 1.1, 1.3, 1.5, 1.7, 3.9];
    const sheets = await buildContactSheets(clip, times);
    expect(sheets.map((s) => s.times)).toEqual([times.slice(0, 9)]);
    await expect(buildContactSheets(clip, [3.8, 3.9])).rejects.toThrow(/frame at/);
  });
});
