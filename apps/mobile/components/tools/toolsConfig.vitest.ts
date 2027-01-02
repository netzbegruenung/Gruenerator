import { describe, expect, it } from 'vitest';

import { WORKPLACE_TOOLS } from './toolsConfig';

describe('WORKPLACE_TOOLS', () => {
  it('holds Sticker & Hintergründe, not the format tiles', () => {
    const ids = WORKPLACE_TOOLS.map((t) => t.id);
    expect(ids).toEqual(['sticker']);
    expect(ids).not.toContain('reel');
    expect(ids).not.toContain('videoeditor');
  });
});
