import { type SharepicSpec } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { quietHeadlineProblem } from './singleImage.js';

const photo = (lines: string[], text?: string): SharepicSpec => ({
  locale: 'de-DE',
  slides: [
    {
      background: { kind: 'foto', filename: 'upload:1', textSeite: 'unten' },
      position: 'unten',
      align: 'links',
      logo: false,
      items: [{ type: 'headline', lines }, ...(text ? [{ type: 'absatz' as const, text }] : [])],
    },
  ],
});
const LONG =
  'Mitten auf der Straße ist Schluss. Wir wollen, dass der Radweg bis zum Bahnhof weitergeht.';

describe('quietHeadlineProblem', () => {
  it('lets a short headline with one sentence pass', () => {
    expect(
      quietHeadlineProblem(photo(['Radweg', '==endet hier=='], 'Er soll weitergehen.'), '')
    ).toBeNull();
  });

  it('names a line that makes the type small, and a long text', () => {
    const note = quietHeadlineProblem(photo(['Radweg zu Ende?', 'Weiter zum Bahnhof!'], LONG), '');
    expect(note).toContain('"Weiter zum Bahnhof!"');
    expect(note).not.toContain('"Radweg zu Ende?"');
    expect(note).toContain('Text unter der Überschrift');
  });

  it('keeps wording the order dictates', () => {
    const order = `Schreib genau: Radweg zu Ende? Weiter zum Bahnhof! ${LONG}`;
    expect(
      quietHeadlineProblem(photo(['Radweg zu Ende?', 'Weiter zum Bahnhof!'], LONG), order)
    ).toBeNull();
  });

  it('leaves carousels and colour slides alone', () => {
    const one = photo(['Eine sehr lange Zeile im Titel']);
    expect(quietHeadlineProblem({ ...one, slides: [...one.slides, ...one.slides] }, '')).toBeNull();
    const colour: SharepicSpec = {
      ...one,
      slides: [{ ...one.slides[0]!, background: { kind: 'farbe', color: 'tanne' } }],
    };
    expect(quietHeadlineProblem(colour, '')).toBeNull();
  });
});
