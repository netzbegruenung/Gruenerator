import { videoAiKeytermsSchema } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { parseKeyterms } from './keyterms';

const numbered = (n: number) => Array.from({ length: n }, (_, i) => `Ort ${i}`);

describe('parseKeyterms', () => {
  it('splits at commas and lines and drops blanks and repeats', () => {
    expect(parseKeyterms(' Alfter, Bornheim\nBad Honnef,,\n Alfter ')).toEqual({
      terms: ['Alfter', 'Bornheim', 'Bad Honnef'],
      error: null,
    });
    expect(parseKeyterms(' \n ')).toEqual({ terms: [], error: null });
  });

  it.each([
    ['two characters', ['Ab']],
    ['one character', ['A']],
    ['40 characters', ['x'.repeat(40)]],
    ['41 characters', ['x'.repeat(41)]],
    ['20 entries', numbered(20)],
    ['21 entries', numbered(21)],
  ])('agrees with the contract on %s', (_, terms) => {
    expect(parseKeyterms(terms.join(', ')).error === null).toBe(
      videoAiKeytermsSchema.safeParse(terms).success
    );
  });

  it('names the entry and the limit', () => {
    expect(parseKeyterms(`Alfter, ${'x'.repeat(41)}`).error).toMatch(
      /xxx“ ist zu lang.*40 Zeichen/
    );
    expect(parseKeyterms('B, Alfter').error).toMatch(/„B“ ist zu kurz.*2 Zeichen/);
    expect(parseKeyterms(numbered(23).join('\n')).error).toBe(
      'Das sind 23 Einträge, möglich sind höchstens 20.'
    );
  });
});
