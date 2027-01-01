import { describe, expect, it } from 'vitest';

import {
  applySharepicBackground,
  applySharepicTextEdits,
  sharepicQuickEditBodySchema,
  sharepicQuickEditFields,
} from './quickEdit.js';
import { type SharepicSpec } from './spec.js';

const spec = (items: unknown[], background: unknown = { kind: 'farbe', color: 'tanne' }) =>
  ({
    locale: 'de-DE',
    slides: [{ background, position: 'mitte', align: 'links', logo: false, items }],
  }) as unknown as SharepicSpec;

const base = spec([
  { type: 'headline', lines: ['Mehr Busse', 'für alle'], akzent: 1 },
  { type: 'text', text: 'Jetzt.' },
  {
    type: 'diagramm',
    art: 'balken',
    werte: [
      { name: 'A', wert: 1 },
      { name: 'B', wert: 2 },
    ],
  },
]);

describe('sharepicQuickEditFields', () => {
  it('lists the items that carry text, with their index', () => {
    expect(sharepicQuickEditFields(base)).toEqual([
      { item: 0, label: 'Überschrift', text: 'Mehr Busse\nfür alle', multiline: true },
      { item: 1, label: 'Text', text: 'Jetzt.', multiline: false },
    ]);
  });
});

describe('applySharepicTextEdits', () => {
  it('rewrites a text and a headline, keeping the accent line', () => {
    const next = applySharepicTextEdits(base, 0, [
      { item: 0, text: 'Mehr Bahnen\nfür alle' },
      { item: 1, text: 'Heute.' },
    ]);
    expect(next?.slides[0]?.items[0]).toEqual({
      type: 'headline',
      lines: ['Mehr Bahnen', 'für alle'],
      akzent: 1,
    });
    expect(next?.slides[0]?.items[1]).toEqual({ type: 'text', text: 'Heute.' });
  });

  it('refuses an item that has no text or does not exist', () => {
    expect(applySharepicTextEdits(base, 0, [{ item: 2, text: 'x' }])).toBeNull();
    expect(applySharepicTextEdits(base, 0, [{ item: 9, text: 'x' }])).toBeNull();
    expect(applySharepicTextEdits(base, 3, [{ item: 0, text: 'x' }])).toBeNull();
  });

  it('refuses a text that breaks the limits', () => {
    expect(applySharepicTextEdits(base, 0, [{ item: 1, text: 'x'.repeat(300) }])).toBeNull();
  });
});

describe('applySharepicBackground', () => {
  it('turns a colour ground into a photo with the text on the lower side', () => {
    const next = applySharepicBackground(base, 0, 'jane-abc-unsplash.jpg');
    expect(next?.slides[0]?.background).toEqual({
      kind: 'foto',
      filename: 'jane-abc-unsplash.jpg',
      textSeite: 'unten',
    });
  });

  it('swaps the file of a photo ground and keeps its other fields', () => {
    const photo = spec([{ type: 'text', text: 'Hi' }], {
      kind: 'foto',
      filename: 'a.jpg',
      textSeite: 'oben',
    });
    expect(applySharepicBackground(photo, 0, 'b.jpg')?.slides[0]?.background).toEqual({
      kind: 'foto',
      filename: 'b.jpg',
      textSeite: 'oben',
    });
  });

  it('never replaces a painted scene or a Vorlage photo', () => {
    const scene = spec([{ type: 'text', text: 'Hi' }], {
      kind: 'foto',
      filename: 'vorlage:x.jpg',
      textSeite: 'unten',
    });
    expect(applySharepicBackground(scene, 0, 'b.jpg')).toBeNull();
  });
});

describe('sharepicQuickEditBodySchema', () => {
  it('needs at least one change', () => {
    expect(sharepicQuickEditBodySchema.safeParse({}).success).toBe(false);
    expect(
      sharepicQuickEditBodySchema.safeParse({ texts: [{ item: 0, text: 'Neu' }] }).success
    ).toBe(true);
    expect(
      sharepicQuickEditBodySchema.safeParse({ background: { query: 'Windrad' } }).success
    ).toBe(true);
    expect(sharepicQuickEditBodySchema.safeParse({ size: '1:1' }).success).toBe(true);
  });

  it('knows only the four sharepic sizes', () => {
    expect(sharepicQuickEditBodySchema.safeParse({ size: '16:9' }).success).toBe(false);
  });
});
