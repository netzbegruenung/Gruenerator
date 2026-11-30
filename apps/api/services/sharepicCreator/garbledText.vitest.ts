import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { validateDraft } from './draftAgent.js';
import { garbledFragment } from './draftValidation.js';

const BRIEF =
  'Mach ein Karussell: Warum wir mehr Bäume in der Stadt brauchen – Schatten, Kühlung, saubere Luft';

const carousel = (texts: string[]) => ({
  slides: texts.map((text) => ({
    background: { kind: 'farbe', color: 'tanne' },
    position: 'mitte',
    align: 'links',
    items: [{ type: 'absatz', text }],
    logo: false,
  })),
});

describe('garbled slide text (#6127)', () => {
  it('flags the corrupted body text seen on a carousel', () => {
    expect(garbledFragment('Hitzefallen.)).Jegofzalse,weite', BRIEF)).toBe(
      'Hitzefallen.)).Jegofzalse'
    );
    expect(garbledFragment('Schatten,Kühlung und Luft', BRIEF)).toBe('Schatten,Kühlung');
    expect(garbledFragment('Bäume kühlen.Sie spenden Schatten', BRIEF)).toBe('kühlen.Sie');
  });

  it('leaves legitimate German text alone', () => {
    for (const text of [
      'Städte werden zu ==Hitzefallen==. Bäume helfen.',
      'Mehr Infos auf ==gruene.de== und www.gruene.at/Klima',
      'Schreib an info@gruene-berlin.de',
      'z.B. Straßenbäume, u.a. Linden',
      'Für alle Bürger:innen und Bürger*innen',
      '3,5 Grad kühler – 1.200 neue Bäume',
      'Aber nicht nur das …',
      'Warten... und warten',
      'Die ((Lösung?)) ist __da__',
      'Mag.a Eva Huber und Dr.in Lisa Berger',
      'Bündnis 90/Die Grünen',
      'Hitze? Bäume! Schatten.',
    ]) {
      expect(garbledFragment(text, BRIEF), text).toBeNull();
    }
  });

  it('accepts a glued fragment the brief itself writes', () => {
    expect(garbledFragment('Kommt nach St.Pölten', 'Termin in St.Pölten')).toBeNull();
  });

  it('turns garbled text into a validation error, so the retry rewrites it', () => {
    const result = validateDraft(
      carousel(['Warum Bäume?', 'Städte werden zu Hitzefallen.)).Jegofzalse,weite']),
      'de-DE',
      BRIEF
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('Slide 2: ');
    const clean = validateDraft(
      carousel(['Warum Bäume?', 'Städte werden zu Hitzefallen. Bäume kühlen sie.']),
      'de-DE',
      BRIEF
    );
    expect(clean.ok).toBe(true);
  });

  it('does not flag the example texts in the creator tests', () => {
    // Every quoted German string in the neighbouring tests stands in for real slide text.
    const here = dirname(fileURLToPath(import.meta.url));
    const flagged = readdirSync(here)
      .filter((f) => f.endsWith('.vitest.ts') && f !== 'garbledText.vitest.ts')
      .flatMap((f) =>
        [...readFileSync(join(here, f), 'utf8').matchAll(/'([^'\n]*[äöüÄÖÜß][^'\n]*)'/g)]
          .map((m) => m[1]!)
          .filter((text) => garbledFragment(text, '') !== null)
          .map((text) => `${f}: ${text}`)
      );
    expect(flagged).toEqual([]);
  });
});
