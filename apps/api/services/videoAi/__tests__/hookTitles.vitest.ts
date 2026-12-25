import { describe, expect, it } from 'vitest';

import { isClickbait, screenHookVariants } from '../hookTitles.js';

const ctx = { spokenNumbers: new Set(['3']), spokenText: 'wir haben lange gewartet' };

describe('isClickbait', () => {
  it.each([
    'Schock: Radweg gestrichen',
    'Du wirst nicht glauben, was passiert',
    'Das ist krass',
    'Eine krasse Wahrheit',
    'Krasser Radweg',
    'Bis zum Ende schauen',
    'Bis zum Ende dranbleiben',
    'Musst du sehen',
    'Bis zum Ende schauen',
    'Eilmeldung aus dem Rathaus',
    'Jetzt handeln!!',
    'Radweg 🔥🔥🔥',
    'DER RADWEG KOMMT JETZT',
  ])('flags %s', (t) => expect(isClickbait(t)).toBe(true));

  it('lets sober titles through', () => {
    expect(isClickbait('Radweg kommt')).toBe(false);
    expect(isClickbait('Radweg bis zum Ende der Legislatur')).toBe(false);
    expect(isClickbait('Krassüberlegt, aber ökologisch')).toBe(false);
    expect(isClickbait('Käskrass')).toBe(false);
    expect(isClickbait('NEIN zum Stopp')).toBe(false);
  });
});

describe('screenHookVariants', () => {
  it('keeps number words, drops unspoken digits, long titles and bad quotes', () => {
    const out = screenHookVariants(
      [
        { art: 'widerspruch', text: 'Drei Jahre gewartet' },
        { art: 'ergebnis', text: 'Seit 12 Jahren nichts' },
        { art: 'frage', text: 'Warum wartet der Radweg schon so lange hier' },
      ],
      ctx
    );
    expect(out).toEqual([{ art: 'widerspruch', text: 'Drei Jahre gewartet' }]);
  });

  it('drops long titles and quotes that were not said', () => {
    expect(
      screenHookVariants(
        [
          { art: 'widerspruch', text: 'a b c d e f g' },
          { art: 'ergebnis', text: 'a'.repeat(81) },
          { art: 'frage', text: '„Alles ist gut“ sagt wer' },
        ],
        ctx
      )
    ).toEqual([]);
  });

  it('keeps a spoken digit and the first variant per art', () => {
    const out = screenHookVariants(
      [
        { art: 'frage', text: 'Warum 3 Jahre?' },
        { art: 'frage', text: 'Und jetzt?' },
      ],
      ctx
    );
    expect(out).toEqual([{ art: 'frage', text: 'Warum 3 Jahre?' }]);
  });

  it('does not let a later variant replace a dropped first one of the same art', () => {
    const out = screenHookVariants(
      [
        { art: 'frage', text: 'Krass, oder?' },
        { art: 'frage', text: 'Warum fehlt der Radweg?' },
      ],
      ctx
    );
    expect(out).toEqual([]);
  });
});
