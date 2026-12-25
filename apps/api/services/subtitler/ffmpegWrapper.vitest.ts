import { execFileSync } from 'child_process';
import fs from 'fs';
import { getPriority } from 'os';

import { describe, expect, it } from 'vitest';

import {
  encoderThreads,
  ffmpegPath,
  ffprobePath,
  spawnFfmpeg,
  withThreadLimit,
} from './ffmpegWrapper.js';

/**
 * Both binaries reach the image through an npm INSTALL SCRIPT, not through the
 * tarball: ffmpeg-static downloads ffmpeg, @ffprobe-installer/<platform> chmods
 * the ffprobe it ships. `allowBuilds` in pnpm-workspace.yaml can switch those
 * scripts off, and when it did (2026-09-16) nothing went red — the one test
 * that touched ffmpeg skipped itself on a missing binary. So assert the binary
 * is there AND runnable: missing is ENOENT, present-but-not-executable is
 * EACCES, and only the version call proves it is neither.
 */
describe('ffmpeg/ffprobe binaries', () => {
  it.each([
    ['ffmpeg', ffmpegPath],
    ['ffprobe', ffprobePath],
  ])('ships %s as an executable that runs', (name, binary) => {
    expect(fs.existsSync(binary), `${name} missing at ${binary}`).toBe(true);
    expect(() => fs.accessSync(binary, fs.constants.X_OK), `${name} not executable`).not.toThrow();
    expect(execFileSync(binary, ['-version'], { encoding: 'utf8' })).toContain(`${name} version`);
  });
});

describe('withThreadLimit', () => {
  it('caps the encoder threads as an option of the output', () => {
    expect(withThreadLimit(['-i', 'in.mp4', '-c:v', 'libx264', 'out.mp4'], 4)).toEqual([
      '-i',
      'in.mp4',
      '-c:v',
      'libx264',
      '-threads',
      '4',
      'out.mp4',
    ]);
  });

  it('leaves a call alone that sets its own thread count', () => {
    const args = ['-threads', '2', '-i', 'in.mp4', '-f', 'rawvideo', '-'];
    expect(withThreadLimit(args, 4)).toBe(args);
  });
});

describe('encoderThreads', () => {
  it('gives a lone encode every core', () => {
    expect(encoderThreads(1, 16)).toBe(16);
  });

  it('splits the cores between the encodes the pool runs', () => {
    expect(encoderThreads(6, 16)).toBe(2);
    expect(encoderThreads(3, 16)).toBe(5);
  });

  it('never drops below two threads', () => {
    expect(encoderThreads(12, 16)).toBe(2);
    expect(encoderThreads(0, 1)).toBe(2);
  });
});

describe('spawnFfmpeg', () => {
  it('runs ffmpeg below the priority of the API process', async () => {
    const proc = spawnFfmpeg(['-f', 'lavfi', '-i', 'nullsrc', '-t', '30', '-f', 'null', '-']);
    try {
      expect(proc.pid).toBeDefined();
      expect(getPriority(proc.pid)).toBeGreaterThan(getPriority());
    } finally {
      proc.kill('SIGKILL');
      await new Promise((resolve) => proc.on('close', resolve));
    }
  });
});
