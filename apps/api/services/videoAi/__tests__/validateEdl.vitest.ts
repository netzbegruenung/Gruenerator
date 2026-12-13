import { type VideoAiEdl } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { numbersIn, validateEdl, type ValidationContext } from '../validateEdl.js';

import { RADWEG_DURATION, radwegUnits, radwegWords } from './fixtures.js';
import { buildTranscriptUnits } from '../transcriptUnits.js';

const ctx: ValidationContext = {
  units: radwegUnits(),
  clips: [
    { id: 'c1', role: 'footage', duration: RADWEG_DURATION },
    { id: 'c2', role: 'broll', duration: 6 },
  ],
  assets: [
    { id: 'a1', kind: 'image' },
    { id: 'm1', kind: 'audio' },
  ],
  target: { minSeconds: 25, maxSeconds: 45 },
  briefTexts: ['Radweg Sauerlacher Straße'],
};

function edl(unitIds: string[], extra: Partial<VideoAiEdl> = {}): VideoAiEdl {
  return {
    version: 1,
    format: '9:16',
    segments: unitIds.map((unitId) => ({ unitId })),
    captions: { enabled: true, template: 'tanne' },
    overlays: [],
    ...extra,
  };
}

/** Gemma with reasoning, spike 2026-11-10: hook first, then spoken order. */
const GOOD = ['c1.s8', 'c1.s5', 'c1.s6', 'c1.s7', 'c1.s11', 'c1.s16', 'c1.s17', 'c1.s18'];
/** Gemma without reasoning: the introduction pushed behind three sentences. */
const SHUFFLED = ['c1.s6', 'c1.s7', 'c1.s8', 'c1.s5', 'c1.s11', 'c1.s16', 'c1.s17', 'c1.s18'];

describe('validateEdl', () => {
  it('accepts the plan the model made with reasoning', () => {
    const result = validateEdl(edl(GOOD), ctx);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.timeline.duration).toBeGreaterThan(20);
  });

  it('rejects reordering beyond the hook', () => {
    const result = validateEdl(edl(SHUFFLED), ctx);
    expect(result).toEqual({ ok: false, errors: [expect.stringContaining('Reihenfolge: c1.s5')] });
  });

  it('requires a named hook to be the first segment', () => {
    expect(validateEdl(edl(GOOD, { hook: 'c1.s8' }), ctx).ok).toBe(true);
    expect(validateEdl(edl(GOOD, { hook: null }), ctx).ok).toBe(true);
    expect(validateEdl(edl(GOOD, { hook: 'c1.s6' }), ctx)).toEqual({
      ok: false,
      errors: [expect.stringContaining('Hook: c1.s6')],
    });
  });

  it('rejects unknown and duplicate units', () => {
    const result = validateEdl(edl(['c1.s5', 'c1.s99', 'c1.s5']), ctx);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors).toEqual([
        expect.stringContaining('c1.s99 gibt es nicht'),
        expect.stringContaining('c1.s5 kommt doppelt'),
      ]);
    }
  });

  it('rejects a cut outside the target length', () => {
    const result = validateEdl(edl(['c1.s5', 'c1.s6']), ctx);
    expect(result).toEqual({ ok: false, errors: [expect.stringContaining('Zu kurz')] });
  });

  it('allows numbers that were said and rejects invented ones', () => {
    const said = edl(GOOD, {
      overlays: [
        {
          kind: 'titel',
          preset: 'hook',
          text: '400 Kinder, kein Radweg',
          atUnit: 'c1.s8',
          durationSeconds: 3,
        },
      ],
    });
    expect(validateEdl(said, ctx).ok).toBe(true);

    const invented = edl(GOOD, {
      overlays: [
        {
          kind: 'titel',
          preset: 'hook',
          text: '500 Kinder in Gefahr',
          atUnit: 'c1.s8',
          durationSeconds: 3,
        },
      ],
    });
    expect(validateEdl(invented, ctx)).toEqual({
      ok: false,
      errors: [expect.stringContaining('Die Zahl 500')],
    });
  });

  it('allows only verbatim quotes', () => {
    const verbatim = edl(GOOD, {
      overlays: [
        {
          kind: 'titel',
          preset: 'statement',
          text: '„Wir bleiben trotzdem dran“',
          atUnit: 'c1.s16',
          durationSeconds: 3,
        },
      ],
    });
    expect(validateEdl(verbatim, ctx).ok).toBe(true);

    const made_up = edl(GOOD, {
      overlays: [
        {
          kind: 'titel',
          preset: 'statement',
          text: '„Die CSU blockiert alles“',
          atUnit: 'c1.s16',
          durationSeconds: 3,
        },
      ],
    });
    expect(validateEdl(made_up, ctx).ok).toBe(false);
  });

  it('checks overlay references', () => {
    const result = validateEdl(
      edl(GOOD, {
        overlays: [
          {
            kind: 'asset',
            assetId: 'nope',
            layout: 'vollbild',
            atUnit: 'c1.s5',
            durationSeconds: 2,
          },
          { kind: 'broll', clipId: 'c1', sourceStart: 0, atUnit: 'c1.s5', durationSeconds: 2 },
          { kind: 'broll', clipId: 'c2', sourceStart: 5, atUnit: 'c1.s5', durationSeconds: 2 },
          {
            kind: 'titel',
            preset: 'hook',
            text: 'Radweg jetzt',
            atUnit: 'c1.s3',
            durationSeconds: 2,
          },
          { kind: 'bauchbinde', atUnit: 'c1.s5', durationSeconds: 3 },
          { kind: 'bauchbinde', atUnit: 'c1.s6', durationSeconds: 3 },
        ],
        music: { assetId: 'a1', volume: 'leise' },
      }),
      ctx
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors).toEqual([
        expect.stringContaining('Bild nope'),
        expect.stringContaining('c1 ist kein B-Roll'),
        expect.stringContaining('c2 ist nur 6.0 s'),
        'Overlay 4 (titel): c1.s3 ist nicht im Schnitt.',
        'Höchstens eine Bauchbinde.',
        expect.stringContaining('Musik a1'),
      ]);
    }
  });
});

describe('numbersIn', () => {
  it('compares thousands and decimals by value', () => {
    expect(numbersIn('1.000 Euro, 70,5 Prozent, 400')).toEqual(['1000', '70.5', '400']);
  });
});

describe('validateEdl overlay density and clickbait', () => {
  const title = (atUnit: string, text: string, durationSeconds = 2) =>
    ({ kind: 'titel', preset: 'statement', text, atUnit, durationSeconds }) as const;
  const image = (atUnit: string, durationSeconds = 2) =>
    ({ kind: 'asset', assetId: 'a1', layout: 'sticker', atUnit, durationSeconds }) as const;
  const short = ['c1.s5', 'c1.s6', 'c1.s7', 'c1.s11'];
  const open = { ...ctx, target: null };

  it('rejects a clickbait title', () => {
    const r = validateEdl(
      edl(GOOD, { overlays: [title('c1.s5', 'Unglaublich, dieser Radweg')] }),
      ctx
    );
    expect(r.ok ? [] : r.errors).toContain('Overlay 1 (titel): Der Titel klingt reißerisch.');
  });

  it('allows hook title, statement title and an image in a short video, rejects a gap under 1.2 s', () => {
    const base = validateEdl(edl(short), open);
    expect(base.ok && base.timeline.duration).toBeLessThan(30);
    const startOf = (i: number) => (base.ok ? base.timeline.pieces[i].outStart : 0);
    expect(startOf(3) - startOf(2)).toBeGreaterThan(2);
    const three = [
      title('c1.s5', 'Eins'),
      title('c1.s6', 'Zwei', 1),
      image('c1.s7', Math.min(1, startOf(3) - startOf(2) - 1.5)),
    ];
    expect(validateEdl(edl(short, { overlays: three }), open).ok).toBe(true);
    // A further image starts 0.5 s after the previous one ends.
    const tight = validateEdl(
      edl(short, {
        overlays: [
          ...three.slice(0, 2),
          image('c1.s7', startOf(3) - startOf(2) - 0.5),
          image('c1.s11'),
        ],
      }),
      open
    );
    expect(tight.ok ? [] : tight.errors).toContain(
      'Overlay 4 (asset): zu dicht an der vorigen Einblendung (mindestens 1,2 s Abstand).'
    );
  });

  it('rejects a fourth overlay in a video under a minute with the count message', () => {
    const r = validateEdl(
      edl(short, {
        overlays: short.map((u) => title(u, `T ${u}`, 1)),
      }),
      open
    );
    expect(r.ok ? [] : r.errors).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^Höchstens 3 Einblendungen bei \d+ s Video, nicht 4\.$/),
      ])
    );
  });

  it('rejects overlays closer than 1.2 s', () => {
    const r = validateEdl(
      edl(short, { overlays: [title('c1.s5', 'Eins', 60), title('c1.s7', 'Zwei')] }),
      open
    );
    expect(r.ok ? [] : r.errors).toContain(
      'Overlay 2 (titel): zu dicht an der vorigen Einblendung (mindestens 1,2 s Abstand).'
    );
  });

  it('does not count lower thirds', () => {
    const r = validateEdl(
      edl(short, {
        overlays: [
          title('c1.s5', 'Eins'),
          title('c1.s7', 'Zwei', 1),
          { kind: 'bauchbinde', atUnit: 'c1.s6', durationSeconds: 2 },
        ],
      }),
      open
    );
    expect(r.ok).toBe(true);
  });
});

describe('validateEdl with a baseline (edits to plans stored before the overlay rules)', () => {
  const short = ['c1.s5', 'c1.s6', 'c1.s7', 'c1.s11'];
  const open = { ...ctx, target: null };
  const t = (atUnit: string, text: string) =>
    ({ kind: 'titel', preset: 'statement', text, atUnit, durationSeconds: 2 }) as const;
  const legacy = edl(short, {
    overlays: [
      t('c1.s5', 'A'),
      t('c1.s5', 'B'),
      t('c1.s6', 'C'),
      t('c1.s7', 'D'),
      t('c1.s11', 'E'),
    ],
  });

  it('is rejected without a baseline, so the legacy plan does violate the rules', () => {
    expect(validateEdl(legacy, open).ok).toBe(false);
  });

  it('lets an unrelated edit through', () => {
    const edited = { ...legacy, captions: { enabled: false, template: 'tanne' as const } };
    expect(validateEdl(edited, open, { baseline: legacy }).ok).toBe(true);
  });

  it('still rejects an overlay the edit adds', () => {
    const added = {
      ...legacy,
      overlays: [
        ...legacy.overlays,
        { kind: 'asset', assetId: 'a1', layout: 'sticker', atUnit: 'c1.s11', durationSeconds: 2 },
      ],
    } as VideoAiEdl;
    const r = validateEdl(added, open, { baseline: legacy });
    expect(r.ok).toBe(false);
  });

  it('keeps a legacy clickbait title, rejects a new one', () => {
    const old = edl(short, { overlays: [t('c1.s5', 'Unglaublich, dieser Radweg')] });
    expect(
      validateEdl({ ...old, captions: { enabled: false, template: 'tanne' as const } }, open, {
        baseline: old,
      }).ok
    ).toBe(true);
    const clean = edl(short, {
      overlays: [{ ...t('c1.s5', 'Der Radweg'), preset: 'hook' }],
    });
    const worse = edl(short, {
      overlays: [{ ...t('c1.s5', 'Unglaublich, dieser Radweg'), preset: 'hook' }],
    });
    expect(validateEdl(worse, open, { baseline: clean }).ok).toBe(false);
  });
});

describe('validateEdl overlay rules with a baseline when the edit shortens the cut', () => {
  // Two takes of the raw clip back to back: 61.76 s, so the cap is 4; without c2.s5 it is 3.
  const units = radwegUnits();
  for (const u of buildTranscriptUnits('c2', radwegWords())) units.set(u.id, u);
  const long = {
    ...ctx,
    units,
    clips: [
      { id: 'c1', role: 'footage' as const, duration: RADWEG_DURATION },
      { id: 'c2', role: 'footage' as const, duration: RADWEG_DURATION },
    ],
    target: null,
  };
  const all = [
    ...Array.from({ length: 20 }, (_, i) => `c1.s${i + 1}`),
    ...['c2.s1', 'c2.s2', 'c2.s3', 'c2.s4', 'c2.s5', 'c2.s6'],
  ];
  const without = (...ids: string[]) => all.filter((u) => !ids.includes(u));
  const t = (atUnit: string, text: string) =>
    ({ kind: 'titel', preset: 'statement', text, atUnit, durationSeconds: 2 }) as const;
  const four = [t('c1.s5', 'Eins'), t('c1.s10', 'Zwei'), t('c2.s1', 'Drei'), t('c2.s6', 'Vier')];

  it('does not block removing a sentence that lowers the cap below the existing count', () => {
    const baseline = edl(all, { overlays: four });
    expect(validateEdl(baseline, long).ok).toBe(true);
    const edited = edl(without('c2.s5'), { overlays: four });
    expect(validateEdl(edited, long, { baseline }).ok).toBe(true);
    // Generation has no baseline and keeps the cap.
    const fresh = validateEdl(edited, long);
    expect(fresh.ok ? [] : fresh.errors).toEqual([
      expect.stringMatching(/^Höchstens 3 Einblendungen/),
    ]);
  });

  it('does not block a removal that pulls two untouched overlays together', () => {
    const three = [t('c1.s5', 'Eins'), t('c2.s3', 'Zwei'), t('c2.s6', 'Drei')];
    const baseline = edl(all, { overlays: three });
    expect(validateEdl(baseline, long).ok).toBe(true);
    const edited = edl(without('c2.s4', 'c2.s5'), { overlays: three });
    expect(validateEdl(edited, long, { baseline }).ok).toBe(true);
    const fresh = validateEdl(edited, long);
    expect(fresh.ok ? [] : fresh.errors).toEqual([expect.stringContaining('zu dicht')]);
  });

  it('still blocks a fifth overlay', () => {
    const baseline = edl(all, { overlays: four });
    const edited = edl(all, { overlays: [...four, t('c1.s15', 'Fünf')] });
    const r = validateEdl(edited, long, { baseline });
    expect(r.ok ? [] : r.errors).toEqual([expect.stringMatching(/^Höchstens 4 Einblendungen/)]);
  });

  it('still blocks moving an overlay next to another one', () => {
    const three = [t('c1.s5', 'Eins'), t('c2.s3', 'Zwei'), t('c2.s6', 'Drei')];
    const baseline = edl(all, { overlays: three });
    const moved = edl(all, { overlays: [three[0], three[1], t('c2.s4', 'Drei')] });
    const r = validateEdl(moved, long, { baseline });
    expect(r.ok ? [] : r.errors).toEqual([expect.stringContaining('zu dicht')]);
  });

  it('enforces both rules without a baseline', () => {
    const crowded = edl(all, { overlays: [...four, t('c2.s2', 'Fünf')] });
    const r = validateEdl(crowded, long);
    expect(r.ok ? [] : r.errors).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^Höchstens 4 Einblendungen/),
        expect.stringContaining('zu dicht'),
      ])
    );
  });
});
