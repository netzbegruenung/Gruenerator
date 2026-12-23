import { describe, expect, it } from 'vitest';

import { checkTexts, textNotes } from './textCheck.js';

const ok = { missing: [], extra: [] };

describe('checkTexts', () => {
  it('accepts the given texts however they are broken, cased or quoted', () => {
    expect(
      checkTexts(
        ['Frohe Weihnachten', '„Danke für eure Zeit!“'],
        ['FROHE', 'Weih\u00adnachten', 'Danke für eure', 'Zeit!']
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

  it('accepts a date over two elements and a dot before the next text', () => {
    expect(checkTexts(['24.12.2026'], ['24.12.', '2026'])).toEqual(ok);
    expect(checkTexts(['Sa, 24.12.', '19 Uhr'], ['Sa, 24.12.', '19 Uhr'])).toEqual(ok);
    expect(checkTexts(['19 Uhr', 'Sa, 24.12.'], ['Sa, 24.12.', '19 Uhr'])).toEqual(ok);
  });

  it('keeps a minus and the mark at the end', () => {
    expect(checkTexts(['-5 % Steuern'], ['5 % Steuern']).missing).toHaveLength(1);
    expect(checkTexts(['5 % Steuern'], ['-5 % Steuern']).extra).toEqual(['-']);
    expect(checkTexts(['5 Grad', '-3 Grad'], ['5 Grad', '−3 Grad'])).toEqual(ok);
    expect(checkTexts(['Halle 5', '-3 Grad'], ['Halle 5', '-3 Grad'])).toEqual(ok);
    expect(checkTexts(['Covid-19'], ['Covid-19'])).toEqual(ok);
    expect(checkTexts(['Steuern runter!'], ['Steuern runter?']).missing).toHaveLength(1);
  });

  it('names an emoji or symbol nobody asked for, and tolerates a dropped bullet', () => {
    expect(checkTexts(['Frohes Fest'], ['Frohes Fest 🎄', '★']).extra).toEqual(['🎄', '★']);
    expect(checkTexts(['Frohes Fest 🎄'], ['Frohes Fest 🎄'])).toEqual(ok);
    expect(checkTexts(['✓ Bus', '• Bahn'], ['Bus', 'Bahn'])).toEqual(ok);
  });

  it('turns violations into notes for the model', () => {
    expect(textNotes(ok)).toEqual([]);
    expect(textNotes({ missing: ['A'], extra: ['B'] })).toHaveLength(2);
  });
});
