import { type VideoAiEdl } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { applyOps, summarizeOps } from '../applyOps.js';

import { radwegUnits } from './fixtures.js';

const units = radwegUnits();
const BASE: VideoAiEdl = {
  version: 1,
  format: '9:16',
  segments: ['c1.s8', 'c1.s5', 'c1.s6', 'c1.s7', 'c1.s11'].map((unitId) => ({
    unitId,
    framing: null,
    zoom: 'normal' as const,
  })),
  captions: { enabled: true, template: 'tanne' },
  overlays: [
    {
      kind: 'titel',
      preset: 'hook',
      text: 'Sicherer Schulweg',
      atUnit: 'c1.s8',
      durationSeconds: 3,
    },
    { kind: 'bauchbinde', atUnit: 'c1.s5', durationSeconds: 4 },
    {
      kind: 'titel',
      preset: 'statement',
      text: 'Jetzt bauen',
      atUnit: 'c1.s7',
      durationSeconds: 3,
    },
  ],
  music: null,
};
const ctx = { units, omitted: { 'c1.s9': 'Abgebrochen' }, removedReason: 'Entfernt' };

const plain = (ids: string[]): VideoAiEdl => ({
  ...BASE,
  overlays: [],
  segments: ids.map((unitId) => ({ unitId, framing: null, zoom: 'normal' as const })),
});

describe('restore_unit without a pulled hook', () => {
  it('restores a sentence spoken before the first one to the front when no hook is pulled', () => {
    const r = applyOps(
      plain(['c1.s5', 'c1.s6', 'c1.s7']),
      [{ kind: 'restore_unit', unitId: 'c1.s3' }],
      ctx
    );
    expect(r.ok && r.edl.segments.map((s) => s.unitId)).toEqual([
      'c1.s3',
      'c1.s5',
      'c1.s6',
      'c1.s7',
    ]);
  });

  it('restores around a single remaining sentence in spoken order', () => {
    const r = applyOps(plain(['c1.s5']), [{ kind: 'restore_unit', unitId: 'c1.s3' }], ctx);
    expect(r.ok && r.edl.segments.map((s) => s.unitId)).toEqual(['c1.s3', 'c1.s5']);
  });
});

describe('applyOps', () => {
  it('restores a sentence at its spoken place and drops it from the omitted list', () => {
    const result = applyOps(BASE, [{ kind: 'restore_unit', unitId: 'c1.s9' }], ctx);
    expect(result.ok && result.edl.segments.map((s) => s.unitId)).toEqual([
      'c1.s8',
      'c1.s5',
      'c1.s6',
      'c1.s7',
      'c1.s9',
      'c1.s11',
    ]);
    expect(result.ok && result.omitted).toEqual({});
  });

  it('lets overlays follow their sentence when segments move or go', () => {
    const result = applyOps(
      BASE,
      [
        { kind: 'remove_segment', unitId: 'c1.s7' },
        { kind: 'set_hook', unitId: 'c1.s6' },
      ],
      ctx
    );
    if (!result.ok) throw new Error(result.error);
    expect(result.edl.segments.map((s) => s.unitId)).toEqual(['c1.s6', 'c1.s5', 'c1.s8', 'c1.s11']);
    const at = result.edl.overlays.map((o) => ('atUnit' in o ? o.atUnit : null));
    // The hook title stays on the opening (now c1.s6), the lower third stays
    // on c1.s5, the statement on the removed c1.s7 hands over to the next
    // survivor c1.s11.
    expect(at).toEqual(['c1.s6', 'c1.s5', 'c1.s11']);
    expect(result.omitted['c1.s7']).toBe('Entfernt');
  });

  it('changes overlays by their index before the round, then adds', () => {
    const result = applyOps(
      BASE,
      [
        { kind: 'add_overlay', overlay: { kind: 'logo', placement: 'abspann' } },
        { kind: 'remove_overlay', index: 2 },
        {
          kind: 'update_overlay',
          index: 0,
          overlay: {
            kind: 'titel',
            preset: 'hook',
            text: 'Radweg jetzt',
            atUnit: 'c1.s8',
            durationSeconds: 2,
          },
        },
      ],
      ctx
    );
    if (!result.ok) throw new Error(result.error);
    expect(result.edl.overlays.map((o) => o.kind)).toEqual(['titel', 'bauchbinde', 'logo']);
    expect(result.edl.overlays[0]).toMatchObject({ text: 'Radweg jetzt' });
  });

  it('stores a caption correction only on a real word', () => {
    const word = units.get('c1.s5')!.words[0];
    const ok = applyOps(
      BASE,
      [{ kind: 'set_caption_text', unitId: 'c1.s5', start: word.start, text: 'Servus' }],
      ctx
    );
    expect(ok.ok && ok.edl.captionFixes).toEqual([
      { unitId: 'c1.s5', start: word.start, text: 'Servus' },
    ]);
    const wrong = applyOps(
      BASE,
      [{ kind: 'set_caption_text', unitId: 'c1.s5', start: 999, text: 'x' }],
      ctx
    );
    expect(wrong.ok).toBe(false);
  });

  it('refuses unknown sentences and an empty cut', () => {
    expect(applyOps(BASE, [{ kind: 'remove_segment', unitId: 'c1.s99' }], ctx).ok).toBe(false);
    const all = BASE.segments.map((s) => ({ kind: 'remove_segment' as const, unitId: s.unitId }));
    expect(applyOps(BASE, all, ctx)).toEqual({
      ok: false,
      error: 'Mindestens ein Satz muss bleiben.',
    });
  });
});

describe('update_overlay', () => {
  it('lays the changed fields over the overlay and keeps it with its sentence', () => {
    const result = applyOps(
      BASE,
      [
        { kind: 'remove_segment', unitId: 'c1.s7' },
        { kind: 'update_overlay', index: 2, overlay: { text: 'Radweg jetzt bauen' } },
      ],
      ctx
    );
    if (!result.ok) throw new Error(result.error);
    expect(result.edl.overlays[2]).toMatchObject({
      kind: 'titel',
      preset: 'statement',
      text: 'Radweg jetzt bauen',
      atUnit: 'c1.s11',
      durationSeconds: 3,
    });
  });

  it('leaves an overlay the round moves where it was put', () => {
    const result = applyOps(
      BASE,
      [
        { kind: 'remove_segment', unitId: 'c1.s7' },
        { kind: 'update_overlay', index: 1, overlay: { atUnit: 'c1.s6' } },
      ],
      ctx
    );
    expect(result.ok && result.edl.overlays[1]).toMatchObject({ atUnit: 'c1.s6' });
  });

  it('moves an overlay to the take swapped in for its sentence', () => {
    const result = applyOps(
      BASE,
      [{ kind: 'swap_take', unitId: 'c1.s7', withUnitId: 'c1.s9' }],
      ctx
    );
    expect(result.ok && result.edl.overlays[2]).toMatchObject({ atUnit: 'c1.s9' });
  });

  it('refuses a patch that breaks the overlay', () => {
    const result = applyOps(
      BASE,
      [{ kind: 'update_overlay', index: 0, overlay: { durationSeconds: 99 } }],
      ctx
    );
    expect(result).toEqual({ ok: false, error: expect.stringContaining('Einblendung 0') });
  });
});

describe('the hook across rounds', () => {
  const ids = (r: ReturnType<typeof applyOps>) => (r.ok ? r.edl.segments.map((s) => s.unitId) : r);
  const hooked = (unitIds: string[], hook: string | null): VideoAiEdl => ({
    ...plain(unitIds),
    hook,
  });

  it('keeps a pulled hook first when a later round restores an earlier sentence', () => {
    const first = applyOps(
      plain(['c1.s5', 'c1.s1', 'c1.s6']),
      [{ kind: 'remove_segment', unitId: 'c1.s1' }],
      ctx
    );
    if (!first.ok) throw new Error(first.error);
    expect(first.edl.hook).toBe('c1.s5');
    const second = applyOps(first.edl, [{ kind: 'restore_unit', unitId: 'c1.s2' }], ctx);
    expect(ids(second)).toEqual(['c1.s5', 'c1.s2', 'c1.s6']);
  });

  it('gives the same cut whatever the order of the sentence ops in a round', () => {
    const edl = plain(['c1.s5', 'c1.s1', 'c1.s6']);
    const a = applyOps(
      edl,
      [
        { kind: 'remove_segment', unitId: 'c1.s1' },
        { kind: 'restore_unit', unitId: 'c1.s2' },
      ],
      ctx
    );
    const b = applyOps(
      edl,
      [
        { kind: 'restore_unit', unitId: 'c1.s2' },
        { kind: 'remove_segment', unitId: 'c1.s1' },
      ],
      ctx
    );
    expect(ids(a)).toEqual(['c1.s5', 'c1.s2', 'c1.s6']);
    expect(ids(b)).toEqual(ids(a));
  });

  it('clears the hook when it is removed and keeps the rest in spoken order', () => {
    const r = applyOps(
      hooked(['c1.s5', 'c1.s1', 'c1.s6'], 'c1.s5'),
      [
        { kind: 'remove_segment', unitId: 'c1.s5' },
        { kind: 'restore_unit', unitId: 'c1.s3' },
      ],
      ctx
    );
    expect(ids(r)).toEqual(['c1.s1', 'c1.s3', 'c1.s6']);
    expect(r.ok && r.edl.hook).toBeNull();
  });

  it('moves the hook to the new take of a swap', () => {
    const r = applyOps(
      hooked(['c1.s5', 'c1.s1', 'c1.s6'], 'c1.s5'),
      [
        { kind: 'swap_take', unitId: 'c1.s5', withUnitId: 'c1.s4' },
        { kind: 'restore_unit', unitId: 'c1.s2' },
      ],
      ctx
    );
    expect(ids(r)).toEqual(['c1.s4', 'c1.s1', 'c1.s2', 'c1.s6']);
    expect(r.ok && r.edl.hook).toBe('c1.s4');
  });

  it('trusts an explicit null over the list order', () => {
    const r = applyOps(
      hooked(['c1.s5', 'c1.s1', 'c1.s6'], null),
      [{ kind: 'restore_unit', unitId: 'c1.s2' }],
      ctx
    );
    expect(ids(r)).toEqual(['c1.s1', 'c1.s2', 'c1.s5', 'c1.s6']);
  });

  it('infers the hook from the order when the plan has no hook field', () => {
    const r = applyOps(
      plain(['c1.s8', 'c1.s5', 'c1.s6']),
      [{ kind: 'restore_unit', unitId: 'c1.s7' }],
      ctx
    );
    expect(ids(r)).toEqual(['c1.s8', 'c1.s5', 'c1.s6', 'c1.s7']);
    expect(r.ok && r.edl.hook).toBe('c1.s8');
    const flat = applyOps(
      plain(['c1.s5', 'c1.s6']),
      [{ kind: 'remove_segment', unitId: 'c1.s6' }],
      ctx
    );
    expect(flat.ok && flat.edl.hook).toBeNull();
  });
});

describe('set_hook', () => {
  it('keeps the opening title on the new hook, the other overlays follow their sentence', () => {
    const r = applyOps(
      {
        ...plain(['c1.s5', 'c1.s1', 'c1.s6']),
        overlays: [
          { kind: 'titel', preset: 'hook', text: 'Radweg', atUnit: 'c1.s5', durationSeconds: 3 },
          {
            kind: 'titel',
            preset: 'statement',
            text: 'Jetzt',
            atUnit: 'c1.s5',
            durationSeconds: 3,
          },
          { kind: 'bauchbinde', atUnit: 'c1.s1', durationSeconds: 4 },
        ],
      },
      [{ kind: 'set_hook', unitId: 'c1.s6' }],
      ctx
    );
    if (!r.ok) throw new Error(r.error);
    expect(r.edl.segments.map((s) => s.unitId)).toEqual(['c1.s6', 'c1.s1', 'c1.s5']);
    expect(r.edl.overlays.map((o) => ('atUnit' in o ? o.atUnit : null))).toEqual([
      'c1.s6',
      'c1.s5',
      'c1.s1',
    ]);
  });

  it('pulls a sentence to the front as the hook and keeps the rest in spoken order', () => {
    const r = applyOps(
      plain(['c1.s5', 'c1.s6', 'c1.s7']),
      [{ kind: 'set_hook', unitId: 'c1.s7' }],
      ctx
    );
    expect(r.ok && r.edl.segments.map((s) => s.unitId)).toEqual(['c1.s7', 'c1.s5', 'c1.s6']);
  });

  it('replaces an existing hook, the old one returns to its spoken place', () => {
    const r = applyOps(
      plain(['c1.s8', 'c1.s5', 'c1.s6']),
      [{ kind: 'set_hook', unitId: 'c1.s6' }],
      ctx
    );
    expect(r.ok && r.edl.segments.map((s) => s.unitId)).toEqual(['c1.s6', 'c1.s5', 'c1.s8']);
  });

  it('removes the hook with null and leaves an unhooked cut untouched', () => {
    const hooked = applyOps(plain(['c1.s8', 'c1.s5']), [{ kind: 'set_hook', unitId: null }], ctx);
    expect(hooked.ok && hooked.edl.segments.map((s) => s.unitId)).toEqual(['c1.s5', 'c1.s8']);
    const flat = applyOps(plain(['c1.s5', 'c1.s6']), [{ kind: 'set_hook', unitId: null }], ctx);
    expect(flat.ok && flat.edl.segments.map((s) => s.unitId)).toEqual(['c1.s5', 'c1.s6']);
  });

  it('refuses a hook that is not in the cut', () => {
    const r = applyOps(plain(['c1.s5']), [{ kind: 'set_hook', unitId: 'c1.s9' }], ctx);
    expect(r).toEqual({ ok: false, error: 'c1.s9 ist nicht im Schnitt.' });
  });

  it('runs after the sentence ops, so a restore in the same round lands in spoken order', () => {
    const r = applyOps(
      plain(['c1.s5', 'c1.s7']),
      [
        { kind: 'set_hook', unitId: 'c1.s7' },
        { kind: 'restore_unit', unitId: 'c1.s6' },
      ],
      ctx
    );
    expect(r.ok && r.edl.segments.map((s) => s.unitId)).toEqual(['c1.s7', 'c1.s5', 'c1.s6']);
  });

  it('can make a sentence restored in the same round the hook', () => {
    const r = applyOps(
      plain(['c1.s5', 'c1.s7']),
      [
        { kind: 'set_hook', unitId: 'c1.s6' },
        { kind: 'restore_unit', unitId: 'c1.s6' },
      ],
      ctx
    );
    expect(r.ok && r.edl.segments.map((s) => s.unitId)).toEqual(['c1.s6', 'c1.s5', 'c1.s7']);
  });
});

describe('framingManual', () => {
  it('is set by set_framing and left alone by set_zoom', () => {
    const framed = applyOps(
      plain(['c1.s5', 'c1.s6']),
      [{ kind: 'set_framing', unitId: 'c1.s5', framing: 'links' }],
      ctx
    );
    expect(framed.ok && framed.edl.segments[0].framingManual).toBe(true);
    expect(framed.ok && framed.edl.segments[1].framingManual).toBeUndefined();
    const zoomed = applyOps(
      plain(['c1.s5', 'c1.s6']),
      [{ kind: 'set_zoom', unitId: 'c1.s5', zoom: 'nah' }],
      ctx
    );
    expect(zoomed.ok && zoomed.edl.segments[0].framingManual).toBeUndefined();
  });
});

describe('set_hook_title', () => {
  it('replaces only the text of the hook title', () => {
    const r = applyOps(BASE, [{ kind: 'set_hook_title', text: 'Der Weg ist frei' }], ctx);
    expect(r.ok && r.edl.overlays[0]).toMatchObject({
      kind: 'titel',
      preset: 'hook',
      text: 'Der Weg ist frei',
      atUnit: 'c1.s8',
      durationSeconds: 3,
    });
    expect(r.ok && r.edl.overlays[2]).toMatchObject(BASE.overlays[2]);
  });

  it('fails with a German message when the cut has no hook title', () => {
    const r = applyOps(plain(['c1.s5', 'c1.s6']), [{ kind: 'set_hook_title', text: 'X' }], ctx);
    expect(r).toEqual({ ok: false, error: 'Im Schnitt gibt es keinen Hook-Titel.' });
  });

  it('keeps the hook title on the new first sentence after set_hook', () => {
    const r = applyOps(
      BASE,
      [
        { kind: 'set_hook', unitId: 'c1.s6' },
        { kind: 'set_hook_title', text: 'Der Weg ist frei' },
      ],
      ctx
    );
    expect(r.ok && r.edl.segments[0].unitId).toBe('c1.s6');
    expect(r.ok && r.edl.overlays[0]).toMatchObject({
      preset: 'hook',
      text: 'Der Weg ist frei',
      atUnit: 'c1.s6',
    });
  });
});

describe('overlays of a removed sentence', () => {
  it('drops a text overlay instead of stacking it on a sentence that has one', () => {
    const edl = {
      ...plain(['c1.s5', 'c1.s6', 'c1.s7']),
      overlays: [
        { kind: 'titel', preset: 'statement', text: 'Eins', atUnit: 'c1.s5', durationSeconds: 2 },
        { kind: 'titel', preset: 'statement', text: 'Zwei', atUnit: 'c1.s6', durationSeconds: 2 },
      ],
    } as VideoAiEdl;
    const r = applyOps(edl, [{ kind: 'remove_segment', unitId: 'c1.s5' }], ctx);
    expect(r.ok && r.edl.overlays).toMatchObject([edl.overlays[1]]);
  });
});

describe('correct_caption', () => {
  const word = units.get('c1.s5')!.words[0];
  const correct = (from: string, to: string) =>
    ({ kind: 'correct_caption', unitId: 'c1.s5', from, to }) as const;

  it('stores the correction on the word it names', () => {
    const r = applyOps(BASE, [correct(word.word, 'Servus')], ctx);
    expect(r.ok && r.edl.captionFixes).toMatchObject([{ unitId: 'c1.s5', start: word.start }]);
  });

  it('lets a later op of the round see the earlier one', () => {
    const r = applyOps(BASE, [correct(word.word, 'Servus'), correct('Servus', 'Pfiati')], ctx);
    expect(r.ok && r.edl.captionFixes?.map((f) => f.start)).toEqual([word.start]);
    expect(r.ok && r.edl.captionFixes?.[0]?.text).toContain('Pfiati');
  });

  it('refuses a sentence outside the cut and words it does not show', () => {
    const outside = applyOps(plain(['c1.s6']), [correct(word.word, 'Servus')], ctx);
    expect(outside).toEqual({ ok: false, error: 'c1.s5 ist nicht im Schnitt.' });
    expect(applyOps(BASE, [correct('Quatschwort', 'x')], ctx).ok).toBe(false);
  });
});

describe('summarizeOps', () => {
  it('names each change', () => {
    expect(summarizeOps([{ kind: 'set_hook_title', text: 'X' }])).toBe('Titel geändert');
    expect(summarizeOps([{ kind: 'set_captions', enabled: true, template: 'balken-tanne' }])).toBe(
      'Untertitel-Vorlage: Balken Tanne'
    );
    expect(
      summarizeOps([
        { kind: 'correct_caption', unitId: 'c1.s5', from: 'a', to: 'b' },
        { kind: 'set_music', music: null },
      ])
    ).toBe('Untertitel korrigiert, Musik entfernt');
    expect(
      summarizeOps([
        { kind: 'remove_segment', unitId: 'c1.s5' },
        { kind: 'remove_segment', unitId: 'c1.s6' },
      ])
    ).toBe('Satz entfernt');
  });

  it('stays within the version label limit', () => {
    const many = summarizeOps([
      { kind: 'remove_segment', unitId: 'c1.s5' },
      { kind: 'restore_unit', unitId: 'c1.s6' },
      { kind: 'set_hook', unitId: 'c1.s6' },
      { kind: 'set_zoom', unitId: 'c1.s6', zoom: 'nah' },
      { kind: 'set_framing', unitId: 'c1.s6', framing: 'links' },
      { kind: 'set_hook_title', text: 'X' },
    ]);
    expect(many.length).toBeLessThanOrEqual(80);
    expect(many.startsWith('Satz entfernt, Satz zurückgeholt')).toBe(true);
  });
});

describe('the opening title when a sentence comes in front', () => {
  const titled = (atUnit: string): VideoAiEdl => ({
    ...plain(['c1.s5', 'c1.s6']),
    overlays: [{ kind: 'titel', preset: 'hook', text: 'Radweg', atUnit, durationSeconds: 3 }],
  });
  const titleOf = (edl: VideoAiEdl, ops: Parameters<typeof applyOps>[1]) => {
    const r = applyOps(edl, ops, ctx);
    if (!r.ok) throw new Error(r.error);
    const [o] = r.edl.overlays;
    return 'atUnit' in o ? o.atUnit : null;
  };

  it('moves to the new first sentence, also with its text changed in the same round', () => {
    const add = { kind: 'restore_unit', unitId: 'c1.s1' } as const;
    expect(titleOf(titled('c1.s5'), [add])).toBe('c1.s1');
    expect(
      titleOf(titled('c1.s5'), [
        add,
        { kind: 'update_overlay', index: 0, overlay: { text: 'Neu' } },
      ])
    ).toBe('c1.s1');
  });

  it('stays where the person put it', () => {
    const add = { kind: 'restore_unit', unitId: 'c1.s1' } as const;
    expect(titleOf(titled('c1.s6'), [add])).toBe('c1.s6');
    expect(
      titleOf(titled('c1.s5'), [
        add,
        { kind: 'update_overlay', index: 0, overlay: { atUnit: 'c1.s6' } },
      ])
    ).toBe('c1.s6');
  });

  it('stays with a sentence added behind it, and goes on when its own is removed', () => {
    expect(titleOf(titled('c1.s5'), [{ kind: 'restore_unit', unitId: 'c1.s7' }])).toBe('c1.s5');
    expect(titleOf(titled('c1.s5'), [{ kind: 'remove_segment', unitId: 'c1.s5' }])).toBe('c1.s6');
  });
});
