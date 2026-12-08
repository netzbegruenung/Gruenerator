import { type SharepicSlide } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { validateReview } from './review.js';

const slides: SharepicSlide[] = [
  {
    background: { kind: 'farbe', color: 'tanne' },
    position: 'mitte',
    align: 'links',
    items: [
      { type: 'headline', lines: ['Mehr Busse', 'aufs Land'] },
      { type: 'text', text: '((Jede Stunde)) ein Bus, auch am Abend.' },
      { type: 'text', text: 'Hallo Welt.' },
      { type: 'text', text: 'Rad wege sind gut' },
      { type: 'text', text: '35 Mio' },
      { type: 'liste', items: ['((Bus)) fährt', 'Bahn fährt'] },
      {
        type: 'iconliste',
        zeilen: [
          { icon: 'check', text: '__Bus__ fährt' },
          { icon: 'check', text: 'Bahn fährt' },
        ],
      },
      { type: 'absatz', text: 'Das ++Wichtige++ zuerst' },
      { type: 'absatz', text: 'Nichts markiert' },
      { type: 'text', text: 'Größere Grünflächen für Ökostrom, süß' },
    ],
    logo: false,
  },
  {
    background: { kind: 'farbe', color: 'tanne' },
    position: 'mitte',
    align: 'links',
    items: [{ type: 'headline', lines: ['Mehr Busse', 'aufs Land'], akzent: 1 }],
    logo: false,
  },
] as SharepicSlide[];

function patchAfter(patch: unknown[]) {
  const result = validateReview({ ok: false, issues: ['x'], patch }, [10, 1], slides);
  if (!result.ok) throw new Error(result.error);
  return result.value.patch;
}

describe('validateReview — accepted wording', () => {
  it('drops a text op that removes a hand mark and appends a dash', () => {
    expect(
      patchAfter([{ op: 'set_text', item: 1, text: 'Jede Stunde ein Bus, auch am Abend.-' }])
    ).toEqual([]);
  });

  it('drops a headline op that adds an accent', () => {
    expect(
      patchAfter([{ op: 'set_headline', item: 0, lines: ['Mehr ==Busse==', 'aufs Land'] }])
    ).toEqual([]);
  });

  it('keeps a genuine fix inside a word', () => {
    const op = { op: 'set_text', item: 1, text: '((Jede Stunde)) eine Bahn, auch am Abend.' };
    expect(patchAfter([op])).toHaveLength(1);
  });

  it('drops edge noise on a plain text without marks', () => {
    expect(patchAfter([{ op: 'set_text', item: 2, text: 'Hallo Welt.-' }])).toEqual([]);
  });

  it('keeps fixes inside a text', () => {
    expect(patchAfter([{ op: 'set_text', item: 3, text: 'Radwege sind gut' }])).toHaveLength(1);
    expect(patchAfter([{ op: 'set_text', item: 4, text: '3,5 Mio' }])).toHaveLength(1);
  });

  it('drops a removed mark in a liste and an iconliste', () => {
    expect(patchAfter([{ op: 'set_text', item: 5, text: 'Bus fährt\nBahn fährt' }])).toEqual([]);
    expect(patchAfter([{ op: 'set_text', item: 6, text: 'Bus fährt\nBahn fährt' }])).toEqual([]);
  });

  it('drops an added and a removed ++ passage', () => {
    expect(patchAfter([{ op: 'set_text', item: 8, text: 'Nichts ++markiert++' }])).toEqual([]);
    expect(patchAfter([{ op: 'set_text', item: 7, text: 'Das Wichtige zuerst' }])).toEqual([]);
  });

  it('drops an accent change on unchanged lines, on a later slide', () => {
    const lines = ['Mehr Busse', 'aufs Land'];
    expect(patchAfter([{ op: 'set_headline', slide: 1, lines, akzent: 0 }])).toEqual([]);
    expect(patchAfter([{ op: 'set_headline', slide: 1, lines }])).toEqual([]);
    expect(patchAfter([{ op: 'set_headline', slide: 1, lines, akzent: 1 }])).toHaveLength(1);
  });

  it('handles umlauts and sharp s', () => {
    const base = 'Größere Grünflächen für Ökostrom, süß';
    expect(patchAfter([{ op: 'set_text', item: 9, text: `${base}.-` }])).toEqual([]);
    expect(
      patchAfter([{ op: 'set_text', item: 9, text: 'Größere Grünflächen für Ökostrom, süße' }])
    ).toHaveLength(1);
  });

  it('keeps a headline that is only re-wrapped', () => {
    const op = { op: 'set_headline', item: 0, lines: ['Mehr', 'Busse aufs', 'Land'] };
    expect(patchAfter([op])).toHaveLength(1);
  });

  it('passes a non-text op untouched', () => {
    expect(patchAfter([{ op: 'set_position', position: 'oben' }])).toHaveLength(1);
  });
});
