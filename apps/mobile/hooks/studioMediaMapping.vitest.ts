import { type ShareListItem } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { toProfilbildItems } from './studioMediaMapping';

// Defaults mirror what `/api/share/recent` actually selects — including the
// columns the old `Share` interface left out (`id`, `thumbnailPath`, `fileSize`).
const share = (
  over: Partial<ShareListItem> & Pick<ShareListItem, 'shareToken'>
): ShareListItem => ({
  id: `row-${over.shareToken}`,
  mediaType: 'image',
  title: 'Ein Bild',
  status: 'ready',
  createdAt: '2026-07-01T10:00:00.000Z',
  thumbnailPath: null,
  fileSize: null,
  duration: null,
  imageType: null,
  imageMetadata: {},
  downloadCount: 0,
  ...over,
});

const saved = {
  v: 1,
  person: { x: 1, y: 2, scale: 0.85 },
  background: { kind: 'id', id: 'tanne' },
  stickers: [],
};

/** A saved Profilbild: the share `toProfilbildItems` keeps. */
const profilbild = (over: Partial<ShareListItem> & Pick<ShareListItem, 'shareToken'>) =>
  share({ imageType: 'profilbild', imageMetadata: { profilbild: saved }, ...over });

describe('saved Profilbilder', () => {
  it('marks them for the editor so the tile reopens instead of the viewer', () => {
    const [item] = toProfilbildItems([profilbild({ shareToken: 'pb' })]);
    expect(item?.editor).toBe('profilbild');
  });

  it('leaves out a canvas export of the profilbild template', () => {
    expect(toProfilbildItems([share({ shareToken: 'cv', imageType: 'profilbild' })])).toEqual([]);
  });

  it('carries the share token as the id, which is what opens the editor', () => {
    const [item] = toProfilbildItems([profilbild({ shareToken: 'tok-123' })]);
    expect(item?.id).toBe('tok-123');
    expect(item?.href).toBe('/share/tok-123');
  });

  it('falls back to the on-demand preview when the API mints no tile URL', () => {
    const [item] = toProfilbildItems([profilbild({ shareToken: 'tok' })]);
    expect(item?.thumbnailUrl).toBe('/api/share/tok/preview?w=400&fmt=webp');
  });

  // `/preview` carries no version segment, so the route caps it at five minutes
  // of freshness; the signed URL is served `immutable` for a year.
  it('prefers the signed tile URL the endpoint mints', () => {
    const [item] = toProfilbildItems([
      profilbild({
        shareToken: 'tok',
        thumbnailUrl: '/api/thumbs/media/tok/abc?sig=s&w=400&fmt=webp',
      }),
    ]);
    expect(item?.thumbnailUrl).toBe('/api/thumbs/media/tok/abc?sig=s&w=400&fmt=webp');
  });

  it('carries the blurhash through and omits a non-string one', () => {
    const [withHash] = toProfilbildItems([
      profilbild({ shareToken: 'a', imageMetadata: { profilbild: saved, blurhash: 'LKO2' } }),
    ]);
    const [withJunk] = toProfilbildItems([
      profilbild({ shareToken: 'b', imageMetadata: { profilbild: saved, blurhash: 42 } }),
    ]);
    expect(withHash?.blurhash).toBe('LKO2');
    expect(withJunk?.blurhash).toBeUndefined();
  });

  it('sorts newest first and survives a row without a usable date', () => {
    const items = toProfilbildItems([
      profilbild({ shareToken: 'alt', createdAt: '2026-01-01T00:00:00.000Z' }),
      profilbild({ shareToken: 'kaputt', createdAt: {} as unknown as string }),
      profilbild({ shareToken: 'neu', createdAt: '2026-07-01T00:00:00.000Z' }),
    ]);
    expect(items.map((i) => i.id)).toEqual(['neu', 'alt', 'kaputt']);
  });
});
