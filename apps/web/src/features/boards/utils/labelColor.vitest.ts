import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { LABEL_COLORS } from './boardDefaults';
import { contrastRatio, readableTextOn } from './labelColor';

describe('readableTextOn', () => {
  it.each(LABEL_COLORS)('text on the default label colour %s reaches 4.5:1', (color) => {
    expect(contrastRatio(color, readableTextOn(color))).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps white on a dark colour', () => {
    expect(readableTextOn('#1f3f33')).toBe('#ffffff');
  });

  it('the label pill in the card detail panel takes its text colour from it', () => {
    const src = readFileSync(resolve(__dirname, '../components/CardDetailPanel.tsx'), 'utf8');
    expect(src).toContain('readableTextOn(lbl.color)');
  });
});
