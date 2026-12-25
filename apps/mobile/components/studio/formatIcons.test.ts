import { STUDIO_FORMATS } from '@gruenerator/shared/studio';
import { describe, expect, it } from '@jest/globals';

import { formatIcon } from './formatIcons';

describe('formatIcon', () => {
  it('has a drawing for every tile the app shows', () => {
    const without = STUDIO_FORMATS.filter(({ id }) => formatIcon(id) === null).map(({ id }) => id);
    // No tiles in the app (`APP_ACTIONS`).
    expect(without).toEqual(['pdf', 'import', 'vorlagen']);
  });
});
