/**
 * Every subtitler route that takes an uploadId answers only the person who
 * created the upload; anyone else gets the answer for a missing one and the
 * upload stays untouched. Real HTTP, real tus store and ownership check;
 * Redis and the processing jobs are stubbed.
 */
import { randomBytes } from 'crypto';
import fs from 'fs/promises';

import express from 'express';
import rateLimit from 'express-rate-limit';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

const redis = vi.hoisted(() => new Map<string, string>());
const jobs = vi.hoisted(() => ({
  startAutoProcessing: vi.fn(),
  startTranscriptionJob: vi.fn(async () => ({ ok: true })),
  exportWithSegments: vi.fn(async () => ({ exportToken: 't', segmentCount: 1 })),
  saveOrUpdateProject: vi.fn(async () => ({ project: { id: 'p' }, isNew: true })),
  scheduleImmediateCleanup: vi.fn(),
}));

vi.mock('../../utils/redis/index.js', () => ({
  redisClient: {
    get: async (key: string) => redis.get(key) ?? null,
    set: vi.fn(async (key: string, value: string) => void redis.set(key, value)),
  },
}));
vi.mock('../../services/subtitler/autoProcessingService.js', () => ({
  startAutoProcessing: jobs.startAutoProcessing,
}));
vi.mock('../../services/subtitler/processingJobService.js', () => ({
  startTranscriptionJob: jobs.startTranscriptionJob,
  startSubtitledVideoExport: vi.fn(),
}));
vi.mock('../../services/subtitler/segmentExportService.js', () => ({
  exportWithSegments: jobs.exportWithSegments,
}));
vi.mock('../../services/subtitler/projectSavingService.js', () => ({
  saveOrUpdateProject: jobs.saveOrUpdateProject,
}));
vi.mock('../../services/subtitler/tusService.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/subtitler/tusService.js')>()),
  scheduleImmediateCleanup: jobs.scheduleImmediateCleanup,
}));

const { cleanupUploadFiles, getFilePathFromUploadId, getUploadStatus, handleBinaryUpload } =
  await import('../../services/subtitler/tusService.js');
const { mountSubtitlerContractRouter } = await import('./subtitlerContractRouter.js');
const { default: binaryRouter } = await import('./processingController.js');

let server: Server;
let base: string;
const created: string[] = [];

beforeAll(async () => {
  const app = express();
  // Stands in for requireAuth.
  app.use((req, _res, next) => {
    Object.assign(req, { user: { id: String(req.headers['x-test-user']), locale: 'de-DE' } });
    next();
  });
  // Limited like in routes.ts, only high enough for the whole file.
  app.use('/api/subtitler', rateLimit({ windowMs: 60_000, limit: 1000 }));
  app.post('/api/subtitler/upload-binary', (req, res) => void handleBinaryUpload(req, res));
  app.use(express.json());
  mountSubtitlerContractRouter(app);
  app.use('/api/subtitler', binaryRouter);
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => resolve());
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await Promise.all(created.map((id) => cleanupUploadFiles(id, 'test')));
  await new Promise((resolve) => server.close(resolve));
});

beforeEach(() => {
  vi.clearAllMocks();
  redis.clear();
});

async function call(user: string, method: string, path: string, body?: unknown) {
  const res = await fetch(`${base}/api/subtitler${path}`, {
    method,
    headers: {
      'x-test-user': user,
      ...(body !== undefined && { 'content-type': 'application/json' }),
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  return { status: res.status, body: await res.text() };
}

/** A sidecar and file as the tus store leaves them. */
async function writeUpload(uploader: string | null): Promise<string> {
  const id = randomBytes(16).toString('hex');
  created.push(id);
  const path = getFilePathFromUploadId(id);
  await fs.writeFile(path, 'video');
  await fs.writeFile(
    `${path}.json`,
    JSON.stringify({ id, size: 5, metadata: { filename: 'a.mp4', ...(uploader && { uploader }) } })
  );
  return id;
}

/** Redis state of finished jobs for this upload id. */
function seedJobs(id: string) {
  redis.set(
    `auto:${id}`,
    JSON.stringify({ status: 'complete', outputPath: getFilePathFromUploadId(id) })
  );
  redis.set(`job:${id}:manual:standard:tief`, JSON.stringify({ status: 'complete', data: 'x' }));
  redis.set(`compression:${id}`, JSON.stringify({ status: 'completed' }));
}

const SEGMENTS = [{ start: 0, end: 1 }];
const project = (uploadId: string) => ({ uploadId, videoFilename: 'a.mp4', subtitles: [] });

const ROUTES: [string, number, (id: string) => [string, string, unknown?]][] = [
  ['internal-video', 200, (id) => ['GET', `/internal-video/${id}`]],
  ['download-chunk', 200, (id) => ['GET', `/download-chunk/${id}/0`]],
  ['auto-download', 200, (id) => ['GET', `/auto-download/${id}`]],
  ['process-auto', 202, (id) => ['POST', '/process-auto', { uploadId: id }]],
  [
    'export-segments',
    202,
    (id) => ['POST', '/export-segments', { uploadId: id, segments: SEGMENTS }],
  ],
  ['process', 202, (id) => ['POST', '/process', { uploadId: id }]],
  ['export-token', 200, (id) => ['POST', '/export-token', { uploadId: id, subtitles: 'x' }]],
  ['result', 200, (id) => ['GET', `/result/${id}`]],
  ['compression-status', 200, (id) => ['GET', `/compression-status/${id}`]],
  ['auto-progress', 200, (id) => ['GET', `/auto-progress/${id}`]],
  ['create project', 201, (id) => ['POST', '/projects', project(id)]],
];

const starts = () => [
  jobs.startAutoProcessing,
  jobs.startTranscriptionJob,
  jobs.exportWithSegments,
  jobs.saveOrUpdateProject,
];

describe.each(ROUTES)('%s', (_name, ownStatus, request) => {
  it('serves the owner', async () => {
    const id = await writeUpload('alice');
    seedJobs(id);
    expect((await call('alice', ...request(id))).status).toBe(ownStatus);
  });

  it.each([
    ["another person's upload", 'alice'],
    ['an upload without a recorded uploader', null],
  ])('answers %s like a missing one', async (_case, uploader) => {
    const missingId = randomBytes(16).toString('hex');
    const missing = await call('mallory', ...request(missingId));
    const id = await writeUpload(uploader);
    seedJobs(id);
    const keys = redis.size;

    const res = await call('mallory', ...request(id));

    expect(res).toEqual(missing);
    expect(redis.size).toBe(keys);
    for (const start of starts()) expect(start).not.toHaveBeenCalled();
    expect((await getUploadStatus(id)).exists).toBe(true);
  });
});

describe('process-auto with several videos', () => {
  it('refuses when any appended upload is foreign', async () => {
    const own = await writeUpload('alice');
    const foreign = await writeUpload('bob');
    const res = await call('alice', 'POST', '/process-auto', {
      uploadId: own,
      appendUploadIds: [foreign],
    });
    expect(res.status).toBe(404);
    expect(jobs.startAutoProcessing).not.toHaveBeenCalled();
  });
});

describe.each(['POST', 'DELETE'])('%s cleanup', (method) => {
  it("removes the owner's upload", async () => {
    const id = await writeUpload('alice');
    expect((await call('alice', method, `/cleanup/${id}`)).status).toBe(200);
    expect(jobs.scheduleImmediateCleanup).toHaveBeenCalledWith(id, 'manual cleanup');
  });

  it.each(['alice', null])('leaves an upload of %s alone for another person', async (uploader) => {
    const id = await writeUpload(uploader);
    const missing = await call('mallory', method, `/cleanup/${randomBytes(16).toString('hex')}`);

    expect(await call('mallory', method, `/cleanup/${id}`)).toEqual(missing);

    expect(jobs.scheduleImmediateCleanup).not.toHaveBeenCalled();
    expect(redis.has(`cancel:${id}`)).toBe(false);
  });
});

describe('after the upload file is gone', () => {
  it.each(['/process-auto', '/process'])('%s keeps the job with its owner', async (route) => {
    const id = await writeUpload('alice');
    await call('alice', 'POST', route, { uploadId: id });
    await cleanupUploadFiles(id, 'test');
    seedJobs(id);
    const status = route === '/process' ? `/result/${id}` : `/auto-progress/${id}`;

    expect((await call('alice', 'GET', status)).status).toBe(200);
    expect((await call('mallory', 'GET', status)).status).toBe(404);
  });
});

describe('mobile binary upload', () => {
  it('records the signed-in uploader and only serves that person', async () => {
    const res = await fetch(`${base}/api/subtitler/upload-binary`, {
      method: 'POST',
      headers: { 'x-test-user': 'alice', 'x-filename': 'clip.mp4', 'content-type': 'video/mp4' },
      body: Buffer.from('video'),
    });
    expect(res.status).toBe(201);
    const { uploadId } = (await res.json()) as { uploadId: string };
    created.push(uploadId);

    expect((await call('mallory', 'POST', '/process-auto', { uploadId })).status).toBe(404);
    expect((await call('alice', 'POST', '/process-auto', { uploadId })).status).toBe(202);
    expect((await call('mallory', 'GET', `/internal-video/${uploadId}`)).status).toBe(404);
    expect((await call('alice', 'GET', `/internal-video/${uploadId}`)).status).toBe(200);
  });
});
