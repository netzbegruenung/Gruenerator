import { GRUENE_ASSET_CATALOG } from '@gruenerator/canvas-editor/grueneAssetCatalog';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { withHostedArt } from './hostedArt';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('withHostedArt', () => {
  it('leaves every path alone on the web', () => {
    const catalog = withHostedArt(GRUENE_ASSET_CATALOG);
    expect(catalog.assets).toEqual(GRUENE_ASSET_CATALOG.assets);
    expect(catalog.illustrations?.basePath).toBe('/illustrations');
    expect(catalog.emojiSrc?.('1f600')).toBe('/emoji/emoji_u1f600.svg');
  });

  it('points emoji and illustrations at the web server in the desktop app', () => {
    vi.stubGlobal('window', { __TAURI__: {} });
    vi.stubEnv('VITE_API_BASE_URL', 'https://gruenerator.eu/api');

    const catalog = withHostedArt(GRUENE_ASSET_CATALOG);

    expect(catalog.illustrations?.basePath).toBe('https://gruenerator.eu/illustrations');
    expect(catalog.emojiSrc?.('1f600')).toBe('https://gruenerator.eu/emoji/emoji_u1f600.svg');
    for (const list of [catalog.assets, catalog.offered ?? []]) {
      const sources = list.map((a) => a.src);
      expect(sources.some((src) => src.startsWith('https://gruenerator.eu/emoji/'))).toBe(true);
      expect(sources.filter((src) => src.startsWith('/emoji/'))).toEqual([]);
      // Logos and stickers stay in the app.
      expect(sources.some((src) => src.startsWith('/'))).toBe(true);
    }
  });
});
