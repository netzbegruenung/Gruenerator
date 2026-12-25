import sharp from 'sharp';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const aiText = vi.fn();
vi.mock('../../ai/generate.js', () => ({ aiText }));
const trackDownload = vi.fn(async () => {});
vi.mock('../../unsplash/UnsplashApiService.js', () => ({
  getUnsplashService: () => ({ trackDownload }),
}));
vi.mock('../catalog.js', () => ({
  stockPhotoCredit: async () => null,
  findStockPhotos: async () => [
    { filename: 'people.jpg', live: null },
    { filename: 'soup.jpg', live: { attribution: { downloadLocation: 'https://u/dl' } } },
  ],
}));
let bytes: Buffer;
vi.mock('../cutOut.js', () => ({ loadSource: async () => bytes }));

const { findPhoto, withoutQuery } = await import('./photos.js');

beforeAll(async () => {
  bytes = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#888' } })
    .png()
    .toBuffer();
});
beforeEach(() => vi.clearAllMocks());

describe('findPhoto', () => {
  it('takes the candidate the look without people names', async () => {
    aiText.mockResolvedValue('2');
    expect((await findPhoto('soup'))?.filename).toBe('soup.jpg');
    expect(trackDownload).toHaveBeenCalledWith('https://u/dl');
  });

  it('takes none when all show people or the look fails', async () => {
    aiText.mockResolvedValueOnce('0');
    expect(await findPhoto('soup')).toBeNull();
    aiText.mockRejectedValueOnce(new Error('down'));
    expect(await findPhoto('soup')).toBeNull();
    expect(trackDownload).not.toHaveBeenCalled();
  });
});

it('names every photo that has no line, each once', () => {
  const html = '<img src="foto:1"><img src="foto:2"><img src="foto:3"><img src="foto:3">';
  expect(withoutQuery(html, `<!-- foto 1: soup bowl -->${html}`)).toEqual(['foto:2', 'foto:3']);
});
