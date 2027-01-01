/**
 * POST /transcribe-upload/stream reads a file by upload id, so only the person
 * who created the upload may transcribe it. A foreign upload answers like a
 * missing one and stays untouched.
 */
import express from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { AddressInfo } from 'node:net';

const tus = vi.hoisted(() => ({
  checkFileExists: vi.fn(),
  getUploadStatus: vi.fn(),
  markUploadAsProcessed: vi.fn(),
  scheduleImmediateCleanup: vi.fn(),
}));
const transcribeBuffer = vi.hoisted(() => vi.fn());

vi.mock('../../services/subtitler/tusService.js', () => ({
  ...tus,
  getFilePathFromUploadId: (id: string) => `/tmp/${id}`,
  getUploadOwner: (s: { metadata?: { metadata?: { uploader?: string } } }) =>
    s.metadata?.metadata?.uploader ?? null,
}));
vi.mock('../../services/voice/mistralVoiceService.js', () => ({ default: {} }));
vi.mock('../../services/voice/protokollService.js', () => ({ identifySpeakers: vi.fn() }));
vi.mock('../../services/voice/transcriptionRouterService.js', () => ({
  extractAudioFromVideoPath: vi.fn(),
  isVideoFile: () => false,
  mayExceedChunkLimit: () => false,
  probeBufferDurationSeconds: vi.fn(),
  transcribeBuffer,
}));
vi.mock('fs', () => ({ default: { promises: { readFile: async () => Buffer.from('audio') } } }));
vi.mock('../../utils/logger.js', () => ({
  createLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
}));

const { default: router } = await import('./voiceController.js');

async function post(): Promise<{ status: number; body: string }> {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    Object.assign(req, { user: { id: 'session-user' } });
    next();
  });
  app.use(router);
  const server = app.listen(0);
  try {
    const { port } = server.address() as AddressInfo;
    const res = await fetch(`http://127.0.0.1:${port}/transcribe-upload/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // eco takes the transcribeBuffer path.
      body: JSON.stringify({ uploadId: 'abc', eco: true }),
    });
    return { status: res.status, body: await res.text() };
  } finally {
    server.close();
  }
}

const uploadBy = (uploader: string | null) => ({
  exists: true,
  metadata: { size: 5, metadata: uploader ? { uploader } : {} },
});

beforeEach(() => {
  vi.clearAllMocks();
  tus.checkFileExists.mockResolvedValue(true);
  transcribeBuffer.mockResolvedValue({ text: 'Hallo', segments: [], hasTimestamps: false });
});

describe('transcribe-upload ownership', () => {
  it('transcribes the own upload', async () => {
    tus.getUploadStatus.mockResolvedValue(uploadBy('session-user'));

    const res = await post();

    expect(res.status).toBe(200);
    expect(res.body).toContain('Hallo');
    expect(tus.scheduleImmediateCleanup).toHaveBeenCalledWith('abc', 'transcription complete');
  });

  it.each([
    ['of another person', uploadBy('someone-else')],
    ['without a recorded uploader', uploadBy(null)],
  ])('answers an upload %s like a missing one and leaves it alone', async (_name, status) => {
    tus.getUploadStatus.mockResolvedValue({ exists: false });
    tus.checkFileExists.mockResolvedValue(false);
    const missing = await post();

    vi.clearAllMocks();
    tus.getUploadStatus.mockResolvedValue(status);
    tus.checkFileExists.mockResolvedValue(true);
    const res = await post();

    expect(res).toEqual(missing);
    expect(res.status).toBe(404);
    expect(transcribeBuffer).not.toHaveBeenCalled();
    expect(tus.markUploadAsProcessed).not.toHaveBeenCalled();
    expect(tus.scheduleImmediateCleanup).not.toHaveBeenCalled();
  });
});
