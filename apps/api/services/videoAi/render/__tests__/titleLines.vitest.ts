import { describe, expect, it } from 'vitest';

import { breakTitle, fitFontSize } from '../titleLines.js';

const box = { width: 864, height: 288 };

describe('breakTitle', () => {
  it('breaks a long title so that it can be read on a phone', () => {
    const title = 'Weniger Strukturen, weniger queere Menschen?';
    const broken = breakTitle(title, box);
    expect(broken.replace(/\n/g, ' ')).toBe(title);
    expect(broken).toContain('\n');
    expect(fitFontSize(broken, box)).toBeGreaterThan(1.7 * fitFontSize(title, box));
  });

  it('keeps a short title in one line', () => {
    expect(breakTitle('Radweg jetzt', box)).toBe('Radweg jetzt');
  });

  it('survives an empty title and a single long word', () => {
    expect(breakTitle('', box)).toBe('');
    expect(breakTitle('Kommunalwahlprogrammdebatte', box)).toBe('Kommunalwahlprogrammdebatte');
  });
});
