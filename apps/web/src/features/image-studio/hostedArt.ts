import { type CanvasAssetCatalog } from '@ggraphic/editor/host';

import { resolveApiAssetUrl } from '../../utils/platform';

/**
 * The catalogue with its emoji and illustrations on the web server. The desktop
 * build leaves `public/emoji` and `public/illustrations` out (~100 MB, see
 * `desktopPublicFilesPlugin.ts`); on the web the paths stay as they are.
 */
export function withHostedArt(catalog: CanvasAssetCatalog): CanvasAssetCatalog {
  const { emojiSrc, illustrations } = catalog;
  const hosted = (asset: CanvasAssetCatalog['assets'][number]) =>
    asset.src.startsWith('/emoji/') ? { ...asset, src: resolveApiAssetUrl(asset.src) } : asset;
  return {
    ...catalog,
    assets: catalog.assets.map(hosted),
    ...(catalog.offered && { offered: catalog.offered.map(hosted) }),
    ...(emojiSrc && { emojiSrc: (code: string) => resolveApiAssetUrl(emojiSrc(code)) }),
    ...(illustrations && {
      illustrations: { ...illustrations, basePath: resolveApiAssetUrl(illustrations.basePath) },
    }),
  };
}
