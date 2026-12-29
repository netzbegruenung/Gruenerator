import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const media = vi.hoisted(() => ({
  getShareByToken: vi.fn(),
  getMediaFilePath: vi.fn((file: string | null) => file),
}));
vi.mock('../sharedMediaService.js', () => ({ getSharedMediaService: () => media }));
const isRemoved = vi.hoisted(() => vi.fn());
vi.mock('../studioAssets/studioAssetShare.js', () => ({ isRemovedStudioAssetShare: isRemoved }));

const { loadPdfMediaImages } = await import('./pdfMediaImages.js');

let dir: string;
let file: string;
beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'pdf-media-'));
  file = path.join(dir, 'a.webp');
  await sharp({ create: { width: 400, height: 200, channels: 3, background: '#46962b' } })
    .webp()
    .toFile(file);
});
afterAll(() => rm(dir, { recursive: true }));

const share = (over: object = {}) => ({
  media_type: 'image',
  status: 'ready',
  file_path: file,
  ...over,
});
const html = '<img src="/api/share/tok-1/preview?w=800"><img src="/api/share/tok-1/preview">';

describe('loadPdfMediaImages', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    media.getShareByToken.mockResolvedValue(share());
    isRemoved.mockResolvedValue(false);
  });

  it('reads a picture once, in a format a PDF can hold', async () => {
    const images = await loadPdfMediaImages(html);
    expect([...images.keys()]).toEqual(['tok-1']);
    expect(images.get('tok-1')).toMatchObject({ type: 'jpg', width: 300 });
    expect((await sharp(images.get('tok-1')!.bytes).metadata()).format).toBe('jpeg');
    expect(media.getShareByToken).toHaveBeenCalledTimes(1);
  });

  it('never calls an address in the document', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch');
    const images = await loadPdfMediaImages(
      '<img src="https://example.org/a.png"><img src="http://169.254.169.254/latest">'
    );
    expect(images.size).toBe(0);
    expect(fetch).not.toHaveBeenCalled();
    expect(media.getShareByToken).not.toHaveBeenCalled();
  });

  it.each([
    ['missing or in the trash', null],
    ['a video', share({ media_type: 'video' })],
    ['still processing', share({ status: 'processing' })],
    ['without its file', share({ file_path: '/nowhere/a.png' })],
  ])('leaves out a share that is %s', async (_name, row) => {
    media.getShareByToken.mockResolvedValue(row);
    expect((await loadPdfMediaImages(html)).size).toBe(0);
  });

  it('leaves out what moderation removed', async () => {
    isRemoved.mockResolvedValue(true);
    expect((await loadPdfMediaImages(html)).size).toBe(0);
  });
});
