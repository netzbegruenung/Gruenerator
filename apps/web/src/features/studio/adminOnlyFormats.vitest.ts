import { STUDIO_FORMATS } from '@gruenerator/shared/studio';
import { describe, expect, it } from 'vitest';

import { gatedToolOf } from '../../config/adminToolsGate';

/**
 * The format strip's gate lives on the tile (`kiSchnittOnly` in
 * `STUDIO_FORMATS`, applied by the server and the shared builder); the page
 * behind it is gated by `adminToolsGate`. Both must say the same, or a tile
 * leads to a 404 or a gated page loses its tile.
 */
describe('gated format tiles', () => {
  it('match the web gate for every tile with a page', () => {
    for (const format of STUDIO_FORMATS) {
      if (format.target.kind !== 'path') continue;
      const isGated = 'kiSchnittOnly' in format && format.kiSchnittOnly === true;
      expect(isGated, format.id).toBe(gatedToolOf(format.target.path) !== null);
    }
  });
});
