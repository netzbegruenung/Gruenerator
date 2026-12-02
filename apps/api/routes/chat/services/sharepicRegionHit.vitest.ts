import { getSharepicTemplateDescriptor } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import {
  creatorRegionHint,
  elementsInRegion,
  stateForRegion,
  withRegionHint,
} from './sharepicRegionHit.js';

const descriptor = getSharepicTemplateDescriptor('zitat-pure')!;
const { width, height } = descriptor.canvas;
const box = (textKey: string, x: number, y: number, w: number, h: number) => ({
  id: `el-${textKey}`,
  textKey,
  x: x * width,
  y: y * height,
  width: w * width,
  height: h * height,
});
const state = {
  elements: [box('quote', 0.1, 0.1, 0.8, 0.3), box('name', 0.1, 0.8, 0.5, 0.05)],
};

describe('elementsInRegion', () => {
  it('names the field under the box', () => {
    const hit = elementsInRegion(state, descriptor, { page: 0, x: 0.2, y: 0.15, w: 0.2, h: 0.1 });
    expect(hit.fields).toEqual(['quote']);
  });

  it('returns no field and a position hint on an empty corner', () => {
    const hit = elementsInRegion(state, descriptor, { page: 0, x: 0.8, y: 0.0, w: 0.15, h: 0.05 });
    expect(hit).toEqual({ fields: [], position: 'oben rechts' });
    expect(withRegionHint('Mach das größer', hit, null)).toContain(
      'markierter Bereich ohne Element'.replace('m', 'M')
    );
  });

  it('tests only the slide the region names', () => {
    const deck = {
      pages: [
        { id: 'a', state: { elements: [] } },
        { id: 'b', state: { elements: [] } },
        { id: 'c', state },
      ],
    };
    const region = { page: 2, x: 0.2, y: 0.15, w: 0.2, h: 0.1 };
    const hit = elementsInRegion(stateForRegion(deck, region), descriptor, region);
    expect(hit.fields).toEqual(['quote']);
    expect(withRegionHint('x', hit, 3)).toContain('gemeint sind: quote');
    expect(withRegionHint('x', hit, 3)).toContain('Folie 3');
  });
});

describe('creatorRegionHint', () => {
  const slide = (items: unknown[]) => ({
    background: { kind: 'farbe', color: 'tanne' },
    position: 'mitte',
    align: 'links',
    logo: true,
    items,
  });
  const spec = (slides: unknown[]) =>
    ({ locale: 'de-DE', slides }) as unknown as Parameters<typeof creatorRegionHint>[1];

  it('names the only text of a single-item slide', () => {
    const out = creatorRegionHint(
      'Mach das größer',
      spec([slide([{ type: 'headline', lines: ['Mehr Busse'] }])]),
      { page: 0, x: 0.1, y: 0.4, w: 0.5, h: 0.2 }
    );
    expect(out).toContain('Mach das größer');
    expect(out).toContain('Überschrift');
    expect(out).toContain('Mitte');
  });

  it('lists the elements top to bottom and the position when several exist', () => {
    const out = creatorRegionHint(
      'Kürzer',
      spec([
        slide([
          { type: 'headline', lines: ['A'] },
          { type: 'absatz', lines: ['B'] },
        ]),
      ]),
      { page: 0, x: 0.1, y: 0.0, w: 0.3, h: 0.1 }
    );
    expect(out).toContain('oben links');
    expect(out).toContain('Überschrift, Absatz');
  });

  it('clamps a page outside the carousel', () => {
    const s = slide([{ type: 'headline', lines: ['A'] }]);
    const out = creatorRegionHint('Größer', spec([s, s]), { page: 5, x: 0, y: 0, w: 0.2, h: 0.2 });
    expect(out).toContain('Folie 2');
  });

  it('names the slide of a carousel', () => {
    const s = slide([{ type: 'headline', lines: ['A'] }]);
    const out = creatorRegionHint('Größer', spec([s, s]), { page: 1, x: 0, y: 0, w: 0.2, h: 0.2 });
    expect(out).toContain('Folie 2');
  });
});
