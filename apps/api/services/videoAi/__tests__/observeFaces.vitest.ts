import { EventEmitter } from 'node:events';
import { PassThrough, Readable } from 'node:stream';

import { beforeEach, describe, expect, it, vi } from 'vitest';

const { run, loadYunet, spawn } = vi.hoisted(() => ({
  run: vi.fn(),
  loadYunet: vi.fn(),
  spawn: vi.fn(),
}));

vi.mock('child_process', () => ({ spawn }));

vi.mock('../../subtitler/ffmpegPool.js', () => ({ ffmpegPool: { run } }));
vi.mock('../faces/yunet.js', () => ({ loadYunet }));

import { FrameSplitter, observeFaces, pairFrames, scaledSize } from '../faces/observeFaces.js';

const opts = { duration: 10, sceneCuts: [], width: 1280, height: 720 };

describe('pairFrames', () => {
  it('marks frame 4k as A and 4k+1 as B', () => {
    expect([0, 1, 2, 3, 4, 5].map(pairFrames)).toEqual(['A', 'B', null, null, 'A', 'B']);
  });
});

describe('FrameSplitter', () => {
  it('assembles frames across chunk boundaries', () => {
    const s = new FrameSplitter(4);
    const bytes = Buffer.from([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const out = [
      ...s.push(bytes.subarray(0, 3)),
      ...s.push(bytes.subarray(3, 6)),
      ...s.push(bytes.subarray(6)),
    ];
    expect(out.map((f) => [...f])).toEqual([
      [1, 2, 3, 4],
      [5, 6, 7, 8],
    ]);
  });
});

describe('scaledSize', () => {
  it('scales the long side to 640 with an even other side', () => {
    expect(scaledSize(1920, 1080)).toEqual({ width: 640, height: 360 });
    expect(scaledSize(1080, 1920)).toEqual({ width: 360, height: 640 });
    expect(scaledSize(1000, 999).height % 2).toBe(0);
  });
});

describe('observeFaces', () => {
  beforeEach(() => {
    run.mockReset();
    loadYunet.mockReset();
  });

  it('returns null without starting ffmpeg when there is no model', async () => {
    loadYunet.mockResolvedValue(null);
    expect(await observeFaces('x.mp4', opts)).toBeNull();
    expect(run).not.toHaveBeenCalled();
  });

  it('returns null when the detector setup throws', async () => {
    loadYunet.mockRejectedValue(new Error('boom'));
    expect(await observeFaces('x.mp4', opts)).toBeNull();
  });

  it('returns null when the ffmpeg run fails', async () => {
    loadYunet.mockResolvedValue({ detect: vi.fn() });
    run.mockRejectedValue(new Error('ffmpeg died'));
    expect(await observeFaces('x.mp4', opts)).toBeNull();
  });
});

describe('observeFaces stream', () => {
  const size = scaledSize(1280, 720);
  const frameBytes = size.width * size.height * 3;

  function fakeFfmpeg(frames: number, strayBytes = 0) {
    const bytes = Buffer.alloc(frames * frameBytes + strayBytes);
    const proc = Object.assign(new EventEmitter(), {
      stdout: Readable.from([bytes]),
      stderr: new PassThrough(),
      kill: vi.fn(),
    });
    proc.stdout.on('end', () => setImmediate(() => proc.emit('close', 0)));
    spawn.mockReturnValue(proc);
  }

  beforeEach(() => {
    spawn.mockReset();
    run.mockImplementation((fn: () => Promise<unknown>) => fn());
  });

  it('skips a pair whose interval touches a scene cut', async () => {
    const detect = vi.fn().mockResolvedValue([]);
    loadYunet.mockResolvedValue({ detect });
    fakeFfmpeg(8); // pairs at t = 0 and t = 1
    const track = await observeFaces('x.mp4', { ...opts, sceneCuts: [1.1] });
    expect(track?.samples.map((s) => s.t)).toEqual([0]);
    expect(detect).toHaveBeenCalledTimes(1);
  });

  it('returns null without usable dimensions', async () => {
    loadYunet.mockResolvedValue({ detect: vi.fn() });
    expect(await observeFaces('x.mp4', { ...opts, width: 0, height: 0 })).toBeNull();
    expect(spawn).not.toHaveBeenCalled();
  });

  it('returns null when the stream does not divide into whole frames', async () => {
    loadYunet.mockResolvedValue({ detect: vi.fn().mockResolvedValue([]) });
    fakeFfmpeg(4, 7);
    expect(await observeFaces('x.mp4', opts)).toBeNull();
  });
});
