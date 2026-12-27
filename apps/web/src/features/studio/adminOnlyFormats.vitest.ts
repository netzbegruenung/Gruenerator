import { STUDIO_FORMATS } from '@gruenerator/shared/studio';
import { describe, expect, it } from 'vitest';

import { gatedToolOf } from '../../config/adminToolsGate';

/**
 * The format strip's admin gate lives on the tile (`adminOnly` in
 * `STUDIO_FORMATS`, applied by the server and the shared builder); the page
 * behind it is gated by `adminToolsGate`. Both must say the same, or a tile
 * leads non-admins to a 404 or an admin-only page loses its tile.
 */
describe('admin-only format tiles', () => {
  it('match the web admin gate for every tile with a page', () => {
    for (const format of STUDIO_FORMATS) {
      if (format.target.kind !== 'path') continue;
      const adminOnly = 'adminOnly' in format && format.adminOnly === true;
      expect(adminOnly, format.id).toBe(gatedToolOf(format.target.path) !== null);
    }
  });
});
