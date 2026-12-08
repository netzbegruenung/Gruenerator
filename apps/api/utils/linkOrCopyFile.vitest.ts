import fs from 'fs/promises';
import os from 'os';
import path from 'path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { linkOrCopyFile } from './linkOrCopyFile.js';

let dir: string;

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'link-or-copy-'));
  await fs.writeFile(path.join(dir, 'src.mp4'), 'video bytes');
});

afterEach(async () => {
  vi.restoreAllMocks();
  await fs.rm(dir, { recursive: true, force: true });
});

describe('linkOrCopyFile', () => {
  it('links, so both paths share one inode', async () => {
    const src = path.join(dir, 'src.mp4');
    const dest = path.join(dir, 'dest.mp4');
    await linkOrCopyFile(src, dest);

    const [a, b] = await Promise.all([fs.stat(src), fs.stat(dest)]);
    expect(b.ino).toBe(a.ino);
    expect(a.nlink).toBe(2);
  });

  it('keeps the bytes when the source is unlinked afterwards (export cleanup)', async () => {
    const src = path.join(dir, 'src.mp4');
    const dest = path.join(dir, 'dest.mp4');
    await linkOrCopyFile(src, dest);
    await fs.unlink(src);

    expect(await fs.readFile(dest, 'utf8')).toBe('video bytes');
  });

  it('copies when a link is impossible (other filesystem)', async () => {
    vi.spyOn(fs, 'link').mockRejectedValueOnce(
      Object.assign(new Error('cross-device'), { code: 'EXDEV' })
    );
    const src = path.join(dir, 'src.mp4');
    const dest = path.join(dir, 'dest.mp4');
    await linkOrCopyFile(src, dest);

    const [a, b] = await Promise.all([fs.stat(src), fs.stat(dest)]);
    expect(b.ino).not.toBe(a.ino);
    expect(await fs.readFile(dest, 'utf8')).toBe('video bytes');
  });

  it('rethrows a missing source instead of masking it with a copy attempt', async () => {
    await expect(
      linkOrCopyFile(path.join(dir, 'missing.mp4'), path.join(dir, 'dest.mp4'))
    ).rejects.toMatchObject({ code: 'ENOENT' });
  });
});
