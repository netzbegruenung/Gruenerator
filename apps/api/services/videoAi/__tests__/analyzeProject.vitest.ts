import { beforeEach, describe, expect, it, vi } from 'vitest';

const transcodeProxy = vi.hoisted(() => vi.fn());

vi.mock('../proxy.js', () => ({ transcodeProxy, speechAudio: vi.fn() }));
vi.mock('../../subtitler/videoMetadata.js', () => ({
  probeVideoMetadata: vi.fn(() => Promise.resolve({ duration: '5' })),
}));
vi.mock('../../sharedMediaService.js', () => ({
  getSharedMediaService: () => ({
    getMediaById: () => Promise.resolve({ file_path: 'a/b.mp4' }),
    getMediaFilePath: () => '/tmp/a/b.mp4',
  }),
}));

import { analyzeOneClip, UnreadableClipError } from '../analyzeProject.js';

describe('analyzeOneClip', () => {
  const run = () =>
    analyzeOneClip(
      { userId: 'u1', title: 'Test', brief: {} as never, inputs: [] } as never,
      { id: 'c1', mediaId: 'm1', role: 'footage', title: 'Kinder', durationSeconds: 5 },
      1
    );

  // Braces: vitest would call a returned mock as the cleanup.
  beforeEach(() => {
    transcodeProxy.mockReset();
  });

  it('leaves out a clip with a good header and broken pictures', async () => {
    transcodeProxy.mockRejectedValue(
      new Error('ffmpeg video-ai-proxy exited with 1: Invalid data found when processing input')
    );
    await expect(run()).rejects.toBeInstanceOf(UnreadableClipError);
  });

  it('keeps any other failure retryable', async () => {
    transcodeProxy.mockRejectedValue(new Error('ffmpeg video-ai-proxy timed out'));
    await expect(run()).rejects.not.toBeInstanceOf(UnreadableClipError);
    await expect(run()).rejects.toThrow('timed out');
  });
});
