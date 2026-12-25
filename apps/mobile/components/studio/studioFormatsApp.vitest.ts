import { type WorkplaceTile } from '@gruenerator/contracts';
import { buildWorkplaceManifest } from '@gruenerator/shared/studio';
import { describe, expect, it, vi } from 'vitest';

vi.mock('expo-router', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@gruenerator/shared/stores', () => ({ useAuthStore: vi.fn() }));
vi.mock('@gruenerator/shared/media-library', () => ({ useWorkplaceManifest: vi.fn() }));
vi.mock('../../config/instance', () => ({ CURRENT_INSTANCE: 'production' }));

const { appWorkplaceTiles } = await import('./studioFormatsApp');

const serverTiles = (isAdmin: boolean) =>
  buildWorkplaceManifest({ instance: 'production', isAdmin, hasSites: isAdmin }, (href) =>
    href.startsWith('/studio/')
  ).tiles;

const ids = (tiles: WorkplaceTile[], videoEditorSupported = true) =>
  appWorkplaceTiles(tiles, { videoEditorSupported }).map((entry) => entry.tile.id);

describe('appWorkplaceTiles', () => {
  it('offers the office tiles it can create natively, and not the others', () => {
    const shown = ids(serverTiles(true));
    for (const id of ['dokument', 'tabelle', 'board', 'whiteboard']) expect(shown).toContain(id);
    for (const id of ['pdf', 'import', 'vorlagen']) expect(shown).not.toContain(id);
  });

  it('shows KI-Schnitt where the server sends it, which is to admins only', () => {
    expect(ids(serverTiles(true))).toContain('ki-schnitt');
    expect(ids(serverTiles(false))).not.toContain('ki-schnitt');
  });

  it('shows the Reel tile only where the Video-Editor can export', () => {
    expect(ids(serverTiles(false), true)).toContain('reel');
    expect(ids(serverTiles(false), false)).not.toContain('reel');
  });

  it("keeps the server's order", () => {
    const tiles = serverTiles(false);
    const reversed = [...tiles].reverse();
    expect(ids(reversed)).toEqual([...ids(tiles)].reverse());
  });

  it('opens a tile newer than this build in the web viewer, if the server allows its page', () => {
    const newer = (embeddable: boolean): WorkplaceTile => ({
      id: 'flyer-2027',
      title: 'Flyer',
      detail: 'A5',
      ratio: [148, 210],
      href: '/studio/flyer/neu',
      embeddable,
    });
    const [entry] = appWorkplaceTiles([newer(true)], { videoEditorSupported: true });
    expect(entry).toMatchObject({ format: null, tile: { href: '/studio/flyer/neu' } });
    expect(ids([newer(false)])).toEqual([]);
    expect(ids([{ ...newer(true), href: null }])).toEqual([]);
  });
});
