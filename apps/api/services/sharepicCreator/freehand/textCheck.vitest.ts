import { describe, expect, it } from 'vitest';

import { checkTexts, textNotes } from './textCheck.js';

const ok = { missing: [], extra: [] };

describe('checkTexts', () => {
  it('accepts the given texts however they are broken, cased or quoted', () => {
    expect(
      checkTexts(
        ['Frohe Weihnachten', '„Danke für eure Zeit!“'],
        ['FROHE', 'Weih\u00adnachten', 'Danke für eure', 'Zeit']
      )
    ).toEqual(ok);
  });

  it('accepts a text split into list items and order of texts changed', () => {
    expect(
      checkTexts(
        ['Reste-Suppe', 'Zutaten: 500 g Gemüse, 1 Zwiebel, Salz'],
        ['Zutaten:', '500 g Gemüse', '1 Zwiebel', 'Salz', 'Reste-Suppe']
      )
    ).toEqual(ok);
  });

  it('names a missing text', () => {
    expect(checkTexts(['Freitag, 21 Uhr', 'Schlosspark'], ['Schlosspark']).missing).toEqual([
      'Freitag, 21 Uhr',
    ]);
  });

  it('names added words, repeats and a changed figure', () => {
    expect(checkTexts(['Sommerkino'], ['Sommerkino', 'Eintritt frei']).extra).toEqual([
      'EINTRITTFREI',
    ]);
    expect(checkTexts(['Sommerkino'], ['Sommerkino', 'Sommerkino']).extra).toHaveLength(1);
    expect(checkTexts(['1.5 Grad'], ['15 Grad']).missing).toEqual(['1.5 Grad']);
    expect(checkTexts(['10 %'], ['10']).missing).toEqual(['10 %']);
    expect(checkTexts(['5 € Rabatt'], ['5 Rabatt']).missing).toHaveLength(1);
  });

  it('keeps a negation and a date range', () => {
    expect(checkTexts(['Kein Eintritt'], ['Eintritt']).missing).toEqual(['Kein Eintritt']);
    expect(checkTexts(['10–12 Uhr'], ['10 - 12 Uhr'])).toEqual(ok);
  });

  it('turns violations into notes for the model', () => {
    expect(textNotes(ok)).toEqual([]);
    expect(textNotes({ missing: ['A'], extra: ['B'] })).toHaveLength(2);
  });
});
