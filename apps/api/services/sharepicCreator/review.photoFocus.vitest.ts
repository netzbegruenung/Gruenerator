import { type SharepicSpec } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { validateReview } from './review.js';

const slide = (gesicht: boolean): SharepicSpec['slides'][number] => ({
  background: {
    kind: 'foto',
    filename: 'upload:1',
    fokus: {
      foto: 'upload:1',
      aspekt: 0.8,
      ...(gesicht && { gesicht: { x: 0.3, y: 0.1, w: 0.3, h: 0.3 } }),
    },
    textSeite: 'unten',
  },
  position: 'unten',
  align: 'links',
  logo: false,
  items: [{ type: 'headline', lines: ['Mehr Busse'] }],
});

const patchFor = (gesicht: boolean, op: Record<string, unknown>) => {
  const result = validateReview(
    { ok: false, issues: ['x'], patch: [{ slide: 0, ...op }] },
    [1],
    [slide(gesicht)]
  );
  return result.ok ? result.value.patch.length : null;
};

describe('the review on a photo placed by its faces', () => {
  it('leaves the text where the program put it', () => {
    expect(patchFor(true, { op: 'set_text_side', textSeite: 'links' })).toBe(0);
    expect(patchFor(true, { op: 'set_position', position: 'oben' })).toBe(0);
  });

  it('may still move it up or down on a photo without people, not into a column', () => {
    expect(patchFor(false, { op: 'set_text_side', textSeite: 'oben' })).toBe(1);
    expect(patchFor(false, { op: 'set_text_side', textSeite: 'rechts' })).toBe(0);
  });
});
