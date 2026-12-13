import { describe, expect, it } from 'vitest';

import { WORKPLACE_TILES } from './toolsConfig';

describe('WORKPLACE_TILES', () => {
  it('opens the Vorlagen from the Studio, not from their own tile', () => {
    const ids = WORKPLACE_TILES.map((t) => t.id);
    expect(ids).toContain('studio');
    expect(ids).not.toContain('vorlagen');
  });

  it('has no Grüneratoren tile — Projekte is the place to work in', () => {
    const ids = WORKPLACE_TILES.map((t) => t.id);
    expect(ids).toContain('projekte');
    expect(ids).not.toContain('agents');
  });
});
