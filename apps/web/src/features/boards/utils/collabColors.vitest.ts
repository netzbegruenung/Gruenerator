import { COLLABORATION_COLORS, readableTextOn as collabReadableTextOn } from '@gruenerator/collab';
import { describe, expect, it } from 'vitest';

import { contrastRatio, readableTextOn } from './labelColor';

describe('text on collaborator colours (WCAG 1.4.3)', () => {
  it.each(COLLABORATION_COLORS)('%s: the chosen text reaches 4.5:1', (color) => {
    expect(contrastRatio(color, collabReadableTextOn(color))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(COLLABORATION_COLORS)('%s: collab and boards helper agree', (color) => {
    expect(collabReadableTextOn(color)).toBe(readableTextOn(color));
  });

  it('white would have failed on most of them (why the helper exists)', () => {
    const failing = COLLABORATION_COLORS.filter((c) => contrastRatio(c, '#ffffff') < 4.5);
    expect(failing.length).toBeGreaterThanOrEqual(8);
  });
});
