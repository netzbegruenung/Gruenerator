import { sharepicSpecSchema } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { repairBooleanStrings, repairNumberStrings } from './numberStringRepair.js';

const slide = (items: unknown[]) => ({ slides: [{ items }] });

describe('repairNumberStrings', () => {
  it('reads a quoted line index as the index (live 18.12.2026, #6720)', () => {
    const raw = slide([{ type: 'headline', lines: ['Windkraft', 'im ==Aufwind=='], akzent: '1' }]);
    const { input, repairs } = repairNumberStrings(raw);
    expect(input).toEqual(
      slide([{ type: 'headline', lines: ['Windkraft', 'im ==Aufwind=='], akzent: 1 }])
    );
    expect(repairs).toEqual(['slides.0.items.0.akzent']);
  });

  it('reads quoted indices inside an akzent array', () => {
    const { input } = repairNumberStrings(
      slide([{ type: 'headline', lines: ['a', 'b', 'c'], akzent: ['1', 2] }])
    );
    expect(input).toEqual(slide([{ type: 'headline', lines: ['a', 'b', 'c'], akzent: [1, 2] }]));
  });

  it('reads quoted chart values, also with a decimal comma', () => {
    const raw = slide([
      {
        type: 'diagramm',
        art: 'balken',
        werte: [
          { name: '2024', wert: '14,1' },
          { name: '2025', wert: '15.4' },
          { name: '2023', wert: 7 },
        ],
      },
    ]);
    const { input } = repairNumberStrings(raw) as { input: ReturnType<typeof slide> };
    expect((input.slides[0]!.items[0] as { werte: unknown }).werte).toEqual([
      { name: '2024', wert: 14.1 },
      { name: '2025', wert: 15.4 },
      { name: '2023', wert: 7 },
    ]);
  });

  it('reads quoted infografik wert and von', () => {
    const { input } = repairNumberStrings(
      slide([
        {
          type: 'infografik',
          form: 'anteil',
          punkte: [{ titel: '9 von 10', icon: 'wind', wert: '9', von: '10' }],
        },
      ])
    ) as { input: ReturnType<typeof slide> };
    expect((input.slides[0]!.items[0] as { punkte: unknown }).punkte).toEqual([
      { titel: '9 von 10', icon: 'wind', wert: 9, von: 10 },
    ]);
  });

  it('leaves what is no plain number for validation to reject', () => {
    // "3.370" is 3370 in German and 3.37 in JSON: guessing would draw the wrong bar.
    const raw = slide([
      { type: 'headline', lines: ['a', 'b'], akzent: 'Wind' },
      {
        type: 'diagramm',
        art: 'balken',
        werte: [
          { name: 'a', wert: '3.370' },
          { name: 'b', wert: '32 %' },
          { name: 'c', wert: '' },
        ],
      },
    ]);
    const { input, repairs } = repairNumberStrings(raw);
    expect(input).toBe(raw);
    expect(repairs).toEqual([]);
  });

  it('leaves zahl.wert alone: there the figure is text', () => {
    const raw = slide([{ type: 'zahl', stil: 'stapel', wert: '32' }]);
    expect(repairNumberStrings(raw).input).toBe(raw);
  });

  it('turns the rejected live draft into one the schema accepts', () => {
    const raw = {
      slides: [
        {
          align: 'zentriert',
          background: { kind: 'farbe', color: 'hellgrau' },
          items: [
            { type: 'dachzeile', text: 'Ausbau 2025' },
            { type: 'headline', lines: ['Windkraft', 'im ==Aufwind=='], akzent: '1' },
            {
              type: 'diagramm',
              art: 'balken',
              werte: [
                { name: '2024', wert: '14,1' },
                { name: '2025', wert: '15,4' },
              ],
              einheit: 'GW',
            },
          ],
          logo: true,
          position: 'mitte',
        },
      ],
      locale: 'de-DE',
    };
    expect(sharepicSpecSchema.safeParse(raw).success).toBe(false);
    expect(sharepicSpecSchema.safeParse(repairNumberStrings(raw).input).success).toBe(true);
  });
});

describe('repairBooleanStrings', () => {
  const spec = (betont: unknown, logo: unknown, pfeil: unknown) => ({
    locale: 'de-DE',
    pfeil,
    slides: ['Erste Slide', 'Zweite Slide'].map((text) => ({
      background: { kind: 'farbe', color: 'tanne' },
      position: 'mitte',
      align: 'links',
      logo,
      items: [
        { type: 'headline', lines: [text] },
        { type: 'absatz', text: 'Ein Satz.', betont },
      ],
    })),
  });

  it('turns a draft with quoted switches into one the schema accepts (#6875)', () => {
    const raw = spec('true', 'true', 'false');
    expect(sharepicSpecSchema.safeParse(raw).success).toBe(false);
    const { input, repairs } = repairBooleanStrings(raw);
    // "false" is false: `z.coerce.boolean()` would make it true.
    expect(input).toEqual(spec(true, true, false));
    expect(sharepicSpecSchema.safeParse(input).success).toBe(true);
    expect(repairs).toContain('slides.0.items.1.betont');
  });

  it('leaves everything else for validation to reject', () => {
    const raw = spec('ja', 1, 'True');
    expect(repairBooleanStrings(raw)).toEqual({ input: raw, repairs: [] });
  });

  it('leaves the word "true" in a text alone', () => {
    const raw = slide([{ type: 'absatz', text: 'true' }]);
    expect(repairBooleanStrings(raw).input).toBe(raw);
  });
});
