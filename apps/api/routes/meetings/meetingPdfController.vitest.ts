import { type AddressInfo } from 'node:net';

import express from 'express';
import { afterAll, beforeEach, expect, it, vi } from 'vitest';

const getMeetingForWork = vi.hoisted(() => vi.fn());
vi.mock('../../services/meetings/meetingRepository.js', () => ({ getMeetingForWork }));

const { default: pdfRouter } = await import('./meetingPdfController.js');

const app = express();
app.use((req, _res, next) => {
  req.user = { id: 'u1' } as typeof req.user;
  next();
});
app.use('/api/meetings', pdfRouter);
const server = app.listen(0);
afterAll(() => {
  server.close();
});
const get = () =>
  fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/meetings/m1/pdf`);

beforeEach(() => {
  vi.resetAllMocks();
});

it('gives a PDF to whoever may read the meeting, and lets nobody store it', async () => {
  getMeetingForWork.mockResolvedValue({
    role: 'reader',
    row: {
      title: 'Vorstandssitzung',
      started_at: new Date('2026-12-22T18:00:00Z'),
      duration_seconds: 600,
      reviewed_at: null,
      voices: [],
      analysis: { summary: 'Kurz.', topics: [], decisions: [], tasks: [] },
    },
  });
  const res = await get();
  expect(res.status).toBe(200);
  expect(res.headers.get('content-type')).toContain('application/pdf');
  expect(res.headers.get('cache-control')).toContain('no-store');
  expect(getMeetingForWork).toHaveBeenCalledWith('m1', 'u1');
  expect(
    Buffer.from(await res.arrayBuffer())
      .subarray(0, 4)
      .toString()
  ).toBe('%PDF');
});

it('is gone for everybody else', async () => {
  getMeetingForWork.mockResolvedValue(null);
  expect((await get()).status).toBe(404);
});
