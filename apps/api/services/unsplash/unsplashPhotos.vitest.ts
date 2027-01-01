import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock('../../database/services/PostgresService.js', () => ({ getPostgresInstance: () => db }));

const unsplash = vi.hoisted(() => ({ getPhoto: vi.fn(), trackDownload: vi.fn() }));
vi.mock('./UnsplashApiService.js', () => ({ getUnsplashService: () => unsplash }));

const { pickUnsplashPhoto, unsplashCredits } = await import('./unsplashPhotos.js');

const STORED = 'https://images.unsplash.com/photo-1500000000000-abcdef123456?ixid=M3w1MDB8MHwx';

beforeEach(() => {
  db.query.mockReset().mockResolvedValue([]);
  unsplash.getPhoto.mockReset().mockResolvedValue({
    filename: 'ada-lens-AbCdEfGhIjK-unsplash.jpg',
    url: `https://images.unsplash.com/photo-1500000000000-abcdef123456?crop=entropy&ixid=M3w1MDB8MHwx&q=80&w=1080`,
    attribution: {
      photographer: 'Ada Lens',
      photographerSlug: 'ada.lens',
      photoId: 'AbCdEfGhIjK',
      downloadLocation: 'https://api.unsplash.com/photos/AbCdEfGhIjK/download',
    },
  });
  unsplash.trackDownload.mockReset().mockResolvedValue(undefined);
});

describe('pickUnsplashPhoto', () => {
  it('records the credit Unsplash names, tracks the download and answers the stored URL', async () => {
    const picked = await pickUnsplashPhoto('AbCdEfGhIjK');
    expect(unsplash.getPhoto).toHaveBeenCalledWith('AbCdEfGhIjK');
    expect(picked).toEqual({
      url: STORED,
      credit: {
        photographer: 'Ada Lens',
        profileUrl: 'https://unsplash.com/@ada.lens?utm_source=gruenerator&utm_medium=referral',
      },
    });
    expect(db.query).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO unsplash_photos'), [
      'photo-1500000000000-abcdef123456',
      'AbCdEfGhIjK',
      'Ada Lens',
      'ada.lens',
    ]);
    expect(unsplash.trackDownload).toHaveBeenCalledWith(
      'https://api.unsplash.com/photos/AbCdEfGhIjK/download'
    );
  });

  it('records nothing for a URL a site cannot store', async () => {
    unsplash.getPhoto.mockResolvedValue({
      filename: 'x',
      url: 'https://images.unsplash.com/premium_photo-1500000000000-abc?ixid=x',
      attribution: { photographer: 'X', photographerSlug: 'x', photoId: 'P' },
    });
    expect(await pickUnsplashPhoto('P')).toBeNull();
    expect(db.query).not.toHaveBeenCalled();
  });
});

describe('unsplashCredits', () => {
  it('answers recorded credits by URL and leaves the rest out', async () => {
    db.query.mockResolvedValue([
      { path: 'photo-1500000000000-abcdef123456', photographer: 'Ada Lens', username: 'ada' },
    ]);
    const other = 'https://images.unsplash.com/photo-1600000000000-ffffff?ixid=Zz';
    const credits = await unsplashCredits([STORED, other, '/api/share/abcdef/preview']);
    expect(db.query).toHaveBeenCalledWith(expect.stringContaining('FROM unsplash_photos'), [
      ['photo-1500000000000-abcdef123456', 'photo-1600000000000-ffffff'],
    ]);
    expect(credits).toEqual({
      [STORED]: {
        photographer: 'Ada Lens',
        profileUrl: 'https://unsplash.com/@ada?utm_source=gruenerator&utm_medium=referral',
      },
    });
  });

  it('asks nothing without Unsplash URLs', async () => {
    expect(await unsplashCredits(['/api/share/abcdef/preview'])).toEqual({});
    expect(db.query).not.toHaveBeenCalled();
  });
});
