import { type AddressInfo } from 'node:net';

import express from 'express';
import { afterAll, beforeEach, expect, it, vi } from 'vitest';

const mayHear = vi.hoisted(() => vi.fn());
const cutClip = vi.hoisted(() => vi.fn());
vi.mock('../../services/meetings/meetingRepository.js', () => ({ mayHear }));
vi.mock('../../services/meetings/meetingAudio.js', () => ({ cutClip }));

const { default: audioRouter } = await import('./meetingAudioController.js');

const app = express();
app.use((req, _res, next) => {
  req.user = { id: 'u1' } as typeof req.user;
  next();
});
app.use('/api/meetings', audioRouter);
const server = app.listen(0);
afterAll(() => {
  server.close();
});
const get = (query: string) =>
  fetch(
    `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/meetings/m1/audio?${query}`
  );

beforeEach(() => {
  vi.resetAllMocks();
  mayHear.mockResolvedValue(true);
  cutClip.mockResolvedValue(Buffer.from('mp3'));
});

it('plays a stretch to the owner and lets nobody store it', async () => {
  const res = await get('from=10&to=25.5');
  expect(res.status).toBe(200);
  expect(res.headers.get('content-type')).toContain('audio/mpeg');
  expect(res.headers.get('cache-control')).toContain('no-store');
  expect(mayHear).toHaveBeenCalledWith('m1', 'u1');
  expect(cutClip).toHaveBeenCalledWith('m1', 10, 25.5);
});

it('cuts nothing for anybody else, or once the audio is gone', async () => {
  mayHear.mockResolvedValue(false);
  expect((await get('from=1&to=2')).status).toBe(404);
  expect(cutClip).not.toHaveBeenCalled();
  mayHear.mockResolvedValue(true);
  cutClip.mockResolvedValue(null);
  expect((await get('from=1&to=2')).status).toBe(404);
});

it.each(['', 'from=5&to=5', 'from=-1&to=3', 'from=0&to=61', 'from=x&to=3'])(
  'refuses the stretch „%s“',
  async (query) => {
    expect((await get(query)).status).toBe(400);
    expect(cutClip).not.toHaveBeenCalled();
  }
);
