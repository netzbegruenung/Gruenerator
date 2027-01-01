/**
 * Eigenes Profilbild: Upload, Entfernen und die feste URL je Person, die ohne
 * eigenes Bild auf den Friend weiterleitet.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';

import express, { type NextFunction, type Request, type Response } from 'express';
import sharp from 'sharp';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'profile-avatars-'));
const SELF = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

const rows = new Map<string, { avatar_image: string | null; avatar_robot_id: number }>();

vi.mock('../../config/uploadsRoot.js', () => ({
  uploadsPath: (...segments: string[]) => path.join(tmpDir, ...segments),
}));

vi.mock('../../database/services/PostgresService/PostgresService.js', () => ({
  getPostgresInstance: () => ({
    queryOne: vi.fn(async (_sql: string, [id]: string[]) => rows.get(id) ?? null),
    query: vi.fn(async (sql: string, params: (string | null)[]) => {
      const id = params[params.length - 1] as string;
      const row = rows.get(id);
      if (row) row.avatar_image = sql.includes('= NULL') ? null : (params[0] as string);
      return [];
    }),
  }),
}));

async function withServer<T>(userId: string | null, fn: (base: string) => Promise<T>): Promise<T> {
  const { default: router, publicAvatarRouter } = await import('./userAvatar.js');
  const app = express();
  app.use((req: Request, _res: Response, next: NextFunction) => {
    if (userId) (req as { user?: { id: string } }).user = { id: userId };
    next();
  });
  app.use('/api/users', publicAvatarRouter);
  app.use('/api/users', router);
  const srv = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  try {
    const { port } = srv.address() as { port: number };
    return await fn(`http://127.0.0.1:${port}/api/users`);
  } finally {
    srv.close();
  }
}

async function pngBlob(): Promise<Blob> {
  const buf = await sharp({
    create: { width: 40, height: 20, channels: 3, background: '#46962b' },
  })
    .png()
    .toBuffer();
  return new Blob([new Uint8Array(buf)], { type: 'image/png' });
}

function upload(base: string, blob: Blob, name = 'bild.png'): Promise<globalThis.Response> {
  const form = new FormData();
  form.append('avatar', blob, name);
  return fetch(`${base}/me/avatar`, { method: 'POST', body: form });
}

const dir = () => path.join(tmpDir, 'profile-avatars');
const files = () => (fs.existsSync(dir()) ? fs.readdirSync(dir()) : []);

beforeEach(() => {
  rows.clear();
  rows.set(SELF, { avatar_image: null, avatar_robot_id: 4 });
  rows.set(OTHER, { avatar_image: null, avatar_robot_id: 7 });
  fs.rmSync(dir(), { recursive: true, force: true });
});

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('profile avatar image', () => {
  it('redirects to the friend while no picture is uploaded', async () => {
    await withServer(SELF, async (base) => {
      const res = await fetch(`${base}/${OTHER}/avatar`, { redirect: 'manual' });
      expect(res.status).toBe(302);
      expect(res.headers.get('location')).toMatch(/^\/images\/profileimages\/7\.webp/);
    });
  });

  it('stores an upload as a square webp and serves it under the fixed url', async () => {
    await withServer(SELF, async (base) => {
      const res = await upload(base, await pngBlob());
      expect(res.status).toBe(200);
      const body = (await res.json()) as { avatar_image: string };
      expect(rows.get(SELF)?.avatar_image).toBe(body.avatar_image);
      expect(files()).toEqual([body.avatar_image]);

      const served = await fetch(`${base}/${SELF}/avatar`);
      expect(served.status).toBe(200);
      expect(served.headers.get('content-type')).toBe('image/webp');
      const meta = await sharp(Buffer.from(await served.arrayBuffer())).metadata();
      expect(meta.width).toBe(meta.height);
    });
  });

  it('replaces the previous file and removes it on delete', async () => {
    await withServer(SELF, async (base) => {
      await upload(base, await pngBlob());
      await new Promise((r) => setTimeout(r, 5));
      await upload(base, await pngBlob());
      expect(files()).toHaveLength(1);

      const del = await fetch(`${base}/me/avatar`, { method: 'DELETE' });
      expect(del.status).toBe(200);
      expect(rows.get(SELF)?.avatar_image).toBeNull();
      expect(files()).toHaveLength(0);
    });
  });

  it('rejects a file that is not an image', async () => {
    await withServer(SELF, async (base) => {
      const res = await upload(base, new Blob(['hi'], { type: 'text/plain' }), 'a.txt');
      expect(res.status).toBe(400);
      expect(rows.get(SELF)?.avatar_image).toBeNull();
    });
  });

  it('rejects uploads without a session but serves the picture', async () => {
    await withServer(null, async (base) => {
      const res = await upload(base, await pngBlob());
      expect(res.status).toBe(401);
      const pic = await fetch(`${base}/${OTHER}/avatar`, { redirect: 'manual' });
      expect(pic.status).toBe(302);
    });
  });

  it('shows the default friend for ids without a profile, 404 for non-uuid ids', async () => {
    await withServer(SELF, async (base) => {
      const bot = await fetch(`${base}/00000000-0000-0000-0000-000000000010/avatar`, {
        redirect: 'manual',
      });
      expect(bot.status).toBe(302);
      expect(bot.headers.get('location')).toMatch(/^\/images\/profileimages\/1\.webp/);
      expect((await fetch(`${base}/me/avatar`)).status).toBe(404);
    });
  });
});
