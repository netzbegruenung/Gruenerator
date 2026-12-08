import { describe, expect, it } from 'vitest';

import { sameSharepicSpec } from './slideRefs.js';
import { type SharepicSpec } from './spec.js';

const spec: SharepicSpec = {
  locale: 'de-DE',
  slides: [
    {
      background: { kind: 'farbe', color: 'tanne' },
      position: 'mitte',
      align: 'links',
      items: [{ type: 'headline', lines: ['Bus'] }],
      logo: false,
    },
  ],
};

describe('sameSharepicSpec', () => {
  it('takes a spelled-out default format for the same sharepic', () => {
    expect(sameSharepicSpec(spec, { ...spec, format: 'post-portrait' })).toBe(true);
  });

  it('tells another format apart', () => {
    expect(sameSharepicSpec(spec, { ...spec, format: 'post-portrait-tall' })).toBe(false);
  });

  it('tells changed content apart', () => {
    const moved = { ...spec, slides: [{ ...spec.slides[0]!, position: 'oben' as const }] };
    expect(sameSharepicSpec(spec, moved)).toBe(false);
  });
});
