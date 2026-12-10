/** GET /api/subtitler/projects/:id/subtitled-video: the finished Reel as a download. */
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { type AddressInfo } from 'net';

import express from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const getProject = vi.fn();

vi.mock('../../middleware/authMiddleware.js', () => ({
  requireAuth: (_q: unknown, _s: unknown, next: () => void) => next(),
}));
vi.mock('../../services/subtitler/index.js', () => ({
  getSubtitlerProjectService: () => ({
    ensureInitialized: async () => {},
    getProject: (...a: unknown[]) => getProject(...a),
    getSubtitledVideoPath: (relative: string) => path.join(dir, relative),
  }),
}));
vi.mock('../../utils/logger.js', () => ({
  createLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
}));

const router = (await import('./projectController.js')).default;

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reel-route-'));
fs.writeFileSync(path.join(dir, 'reel.mp4'), Buffer.from('0123456789'));

let server: http.Server;
let url = '';

beforeAll(() => {
  const app = express();
  app.use((req, _res, next) => {
    (req as unknown as { user: { id: string } }).user = { id: 'u1' };
    next();
  });
  app.use('/projects', router);
  server = app.listen(0);
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/projects/p1/subtitled-video`;
});
afterAll(() => {
  server.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
beforeEach(() => vi.clearAllMocks());

describe('subtitled video route', () => {
  it('sends the rendered file as an attachment named after the project', async () => {
    getProject.mockResolvedValue({ title: 'Mein Reel', subtitled_video_path: 'reel.mp4' });
    const res = await fetch(url);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('video/mp4');
    expect(res.headers.get('content-disposition')).toContain('attachment');
    expect(res.headers.get('content-disposition')).toContain('Mein%20Reel.mp4');
    expect(await res.text()).toBe('0123456789');
    expect(getProject).toHaveBeenCalledWith('u1', 'p1');
  });

  it('answers 404 for a project that is missing, foreign or trashed', async () => {
    getProject.mockRejectedValue(new Error('Project not found'));
    expect((await fetch(url)).status).toBe(404);
  });

  it('answers 404 while the project has no rendered video', async () => {
    getProject.mockResolvedValue({ title: 'Roh', subtitled_video_path: null });
    expect((await fetch(url)).status).toBe(404);
  });

  it('answers 404 when the rendered file is gone', async () => {
    getProject.mockResolvedValue({ title: 'Weg', subtitled_video_path: 'gone.mp4' });
    expect((await fetch(url)).status).toBe(404);
  });
});
