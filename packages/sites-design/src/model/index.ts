/**
 * The DOM-free half of the site design: plain calculations a native client can run too (the app
 * draws the overview's miniatures with them). Everything here imports only `@gruenerator/contracts`
 * and its own siblings; `modelImports.vitest.ts` keeps it that way.
 */
export { variantPreview, type PreviewBand } from './swatches.js';
export { initialsOf, siteTilePreview, type SiteTileBand, type SiteTilePreview } from './tile.js';
