import { chooseVideoAiThemesBodySchema } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { type StoredVideoAiThemes } from '../projectTypes.js';
import { reelsOf } from '../themes/chooseThemes.js';
import { resolveThemes, type ThemesAnswer, type ThemesInput } from '../themes/findThemes.js';
import { reelScope } from '../themes/reelScope.js';

import { RADWEG_DURATION, radwegUnits } from './fixtures.js';

const units = [...radwegUnits().values()];
const clip = { quality: [], title: 'x', summary: '' };
const input: ThemesInput = {
  topic: 'Radweg',
  clips: [
    { ...clip, id: 'c1', role: 'footage', duration: RADWEG_DURATION },
    { ...clip, id: 'c2', role: 'broll', duration: 8 },
  ],
  units,
  takes: [{ unitIds: ['c1.s5', 'c1.s6'], preferred: 'c1.s6' }] as never,
};
const theme = (
  titel: string,
  von: string,
  bis: string,
  extra: Partial<ThemesAnswer['themen'][number]> = {}
): ThemesAnswer['themen'][number] => ({
  titel,
  kernsatz: von,
  abschnitte: [{ von, bis }],
  broll: [],
  ...extra,
});
const resolve = (...themen: ThemesAnswer['themen']) => resolveThemes({ themen }, input);

describe('resolveThemes', () => {
  it('turns ranges into sentences, counts repeated takes once and takes the quote from the text', () => {
    const r = resolve(
      theme('Schulweg', 'c1.s5', 'c1.s7', {
        kernsatz: 'c1.s7',
        broll: ['c2', 'c9'],
        passt_zum_briefing: true,
      })
    );
    if (!r.ok) throw new Error(r.error);
    const own = units.filter((u) => ['c1.s6', 'c1.s7'].includes(u.id));
    expect(r.themes[0]).toMatchObject({
      id: 't1',
      quote: units.find((u) => u.id === 'c1.s7')!.text,
      clipIds: ['c1', 'c2'],
      matchesBrief: true,
      unitIds: ['c1.s5', 'c1.s6', 'c1.s7'],
    });
    expect(r.themes[0].seconds).toBeCloseTo(own.reduce((s, u) => s + u.end - u.start, 0));
  });

  it('sends back unknown ids, reversed ranges and a sentence in two topics', () => {
    expect(resolve(theme('A', 'c1.s5', 'c9.s1'))).toMatchObject({ ok: false });
    expect(resolve(theme('A', 'c1.s7', 'c1.s5'))).toMatchObject({ ok: false });
    expect(resolve(theme('A', 'c1.s5', 'c1.s7'), theme('B', 'c1.s7', 'c1.s8'))).toEqual({
      ok: false,
      error: expect.stringContaining('zwei Themen'),
    });
  });
});

describe('one reel per topic', () => {
  const r = resolve(
    theme('Schulweg', 'c1.s5', 'c1.s7'),
    theme('Gruß', 'c1.s16', 'c1.s18', { broll: ['c2'] })
  );
  if (!r.ok) throw new Error(r.error);
  const list = r.themes;
  const scope = (chosen: StoredVideoAiThemes['chosen'], edl = null as never) =>
    reelScope({ list, chosen }, edl);

  it('limits a reel to its topic, and not at all with everything in one', () => {
    const s = scope(['t1'])!;
    expect([...s.units]).toEqual(['c1.s5', 'c1.s6', 'c1.s7']);
    expect([...s.clips]).toEqual(['c1']);
    expect(scope(['t1', 't2'])).toBeNull();
    expect(scope(null)).toBeNull();
    expect(reelScope(null)).toBeNull();
  });

  it('lets in what the person put in by hand', () => {
    const s = scope(['t1'], {
      scenes: [{ id: 's1', name: 'x', unitIds: ['c1.s5', 'c1.s17'] }],
      overlays: [{ kind: 'broll', clipId: 'c2' }],
    } as never)!;
    expect(s.units.has('c1.s17')).toBe(true);
    expect(s.clips.has('c2')).toBe(true);
  });

  it('makes one reel each, or one of all', () => {
    const body = (themeIds: string[], together: boolean) =>
      reelsOf(list, chooseVideoAiThemesBodySchema.parse({ themeIds, together }))?.map((reel) =>
        reel.map((t) => t.id)
      );
    expect(body(['t2', 't1'], false)).toEqual([['t1'], ['t2']]);
    expect(body(['t1', 't2'], true)).toEqual([['t1', 't2']]);
    expect(body(['t7'], false)).toBeUndefined();
  });
});
