import { type VideoAiEdl, type VideoAiOp } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { applyOps } from '../applyOps.js';
import {
  conversationOf,
  chainTo,
  findChange,
  pinOverlayIds,
  replay,
  toChanges,
} from '../history.js';
import { type StoredVideoAiVersion } from '../projectTypes.js';
import { ensureScenes } from '../scenes.js';
import { outsideScope } from '../sceneScope.js';

import { radwegUnits } from './fixtures.js';

const units = radwegUnits();
const ctx = { units, omitted: {}, removedReason: 'Entfernt' };
const all = [...units.keys()];
const segment = (unitId: string) => ({ unitId, framing: null, zoom: 'normal' as const });

/** Two scenes: s5 s6 s7 | s8 s11; everything else is out. */
const PLAN: VideoAiEdl = ensureScenes(
  {
    version: 1,
    format: '9:16',
    segments: ['c1.s5', 'c1.s6', 'c1.s7', 'c1.s8', 'c1.s11'].map(segment),
    scenes: [
      { id: 's1', name: 'Schulweg', unitIds: ['c1.s5', 'c1.s6', 'c1.s7'] },
      { id: 's2', name: 'Forderung', unitIds: ['c1.s8', 'c1.s11'] },
    ],
    hook: null,
    captions: { enabled: true, template: 'tanne' },
    overlays: [
      { kind: 'titel', preset: 'statement', text: 'Eins', atUnit: 'c1.s7', durationSeconds: 2 },
      { kind: 'titel', preset: 'statement', text: 'Zwei', atUnit: 'c1.s11', durationSeconds: 2 },
    ],
    music: null,
  },
  all
);

function run(ops: VideoAiOp[], edl = PLAN) {
  const r = applyOps(edl, ops, ctx);
  if (!r.ok) throw new Error(r.error);
  return r;
}
const cut = (edl: VideoAiEdl) => edl.segments.map((s) => s.unitId);

describe('ensureScenes', () => {
  it('shows a plan without scenes as one scene that holds every sentence', () => {
    const { scenes: _scenes, ...old } = PLAN;
    const plan = ensureScenes(old, all);
    expect(plan.scenes).toHaveLength(1);
    expect([...plan.scenes[0].unitIds].sort()).toEqual([...all].sort());
    expect(cut(run([], old).edl)).toEqual(cut(PLAN));
  });

  it('keeps every sentence in exactly one scene', () => {
    const listed = (PLAN.scenes ?? []).flatMap((s) => s.unitIds);
    expect(new Set(listed).size).toBe(listed.length);
    expect(listed).toHaveLength(all.length);
  });

  it('gives overlays ids that survive a second reading', () => {
    expect(ensureScenes(PLAN, all)).toEqual(PLAN);
    expect(new Set(PLAN.overlays.map((o) => o.id)).size).toBe(2);
  });
});

describe('a whole clip put in', () => {
  const clip = (clipId: string, from: string) => {
    const unit = units.get(from);
    if (!unit) throw new Error(from);
    return { ...unit, id: `${clipId}.s1`, clipId };
  };
  const more = new Map(units);
  for (const id of ['c2', 'c3']) more.set(`${id}.s1`, clip(id, 'c1.s5'));
  more.set('c2.s2', { ...clip('c2', 'c1.s6'), id: 'c2.s2' });
  const put = (edl: VideoAiEdl, ...unitIds: string[]) => {
    const r = applyOps(
      edl,
      unitIds.map((unitId) => ({ kind: 'restore_unit', unitId, ownScene: true })),
      { ...ctx, units: more }
    );
    if (!r.ok) throw new Error(r.error);
    return r.edl;
  };

  it('gets a scene of its own, with the sentences that stay out in it', () => {
    const edl = put(PLAN, 'c2.s1');
    expect(edl.scenes.map((s) => s.name)).toEqual(['Schulweg', 'Forderung', 'Neue Szene']);
    expect(edl.scenes[2]).toMatchObject({ id: 's3', unitIds: ['c2.s1', 'c2.s2'] });
    expect(cut(edl).at(-1)).toBe('c2.s1');
    const listed = edl.scenes.flatMap((s) => s.unitIds);
    expect(new Set(listed).size).toBe(listed.length);

    const both = put(edl, 'c3.s1');
    expect(both.scenes.map((s) => s.name).at(-1)).toBe('Neue Szene 2');
  });

  it('goes in front when it was said first, but never before the hook', () => {
    const said = new Map(
      ['c1.s1', 'c2.s1', 'c2.s2'].map((id) => [
        id,
        { ...clip(id.slice(0, 2), 'c1.s5'), id, clipId: id.slice(0, 2) },
      ])
    );
    const names = (hook: string | null) => {
      const r = applyOps(
        {
          ...PLAN,
          hook,
          segments: ['c2.s1', 'c2.s2'].map(segment),
          scenes: [{ id: 's1', name: 'Gruß', unitIds: ['c2.s1', 'c2.s2'] }],
          overlays: [],
        },
        [{ kind: 'restore_unit', unitId: 'c1.s1', ownScene: true }],
        { ...ctx, units: said }
      );
      if (!r.ok) throw new Error(r.error);
      return r.edl.scenes.map((s) => s.name);
    };
    expect(names(null)).toEqual(['Neue Szene', 'Gruß']);
    expect(names('c2.s1')).toEqual(['Gruß', 'Neue Szene']);
  });

  it('goes back to its scene when the cut had left it out with a reason', () => {
    const r = applyOps(PLAN, [{ kind: 'restore_unit', unitId: 'c2.s1', ownScene: true }], {
      ...ctx,
      units: more,
      omitted: { 'c2.s1': 'kürzerer Anlauf' },
    });
    if (!r.ok) throw new Error(r.error);
    expect(r.edl.scenes?.map((s) => s.name)).toEqual(['Schulweg', 'Forderung']);
  });

  it('comes back into the scene it already had', () => {
    const edl = put(PLAN, 'c2.s1', 'c2.s2');
    const out = applyOps(edl, [{ kind: 'set_scene_enabled', sceneId: 's3', enabled: false }], {
      ...ctx,
      units: more,
    });
    if (!out.ok) throw new Error(out.error);
    expect(put(out.edl, 'c2.s1', 'c2.s2').scenes).toHaveLength(edl.scenes.length);
  });
});

describe('moves by hand', () => {
  it('moves a sentence past the next one that is in, only inside its scene', () => {
    expect(cut(run([{ kind: 'move_unit', unitId: 'c1.s7', direction: 'earlier' }]).edl)).toEqual([
      'c1.s5',
      'c1.s7',
      'c1.s6',
      'c1.s8',
      'c1.s11',
    ]);
    const r = applyOps(PLAN, [{ kind: 'move_unit', unitId: 'c1.s7', direction: 'later' }], ctx);
    expect(r.ok).toBe(false);
  });

  it('brings a removed sentence back to where the person had moved it', () => {
    const moved = run([{ kind: 'move_unit', unitId: 'c1.s7', direction: 'earlier' }]).edl;
    const without = run([{ kind: 'remove_segment', unitId: 'c1.s7' }], moved).edl;
    expect(cut(run([{ kind: 'restore_unit', unitId: 'c1.s7' }], without).edl)).toEqual(cut(moved));
  });

  it('moves a scene and takes one out and back as it was', () => {
    const swapped = run([{ kind: 'move_scene', sceneId: 's2', direction: 'earlier' }]).edl;
    expect(cut(swapped)).toEqual(['c1.s8', 'c1.s11', 'c1.s5', 'c1.s6', 'c1.s7']);
    const off = run([{ kind: 'set_scene_enabled', sceneId: 's2', enabled: false }]);
    expect(cut(off.edl)).toEqual(['c1.s5', 'c1.s6', 'c1.s7']);
    expect(off.edl.scenes).toHaveLength(2);
    expect(off.omitted['c1.s8']).toBe('Entfernt');
    const on = run([{ kind: 'set_scene_enabled', sceneId: 's2', enabled: true }], off.edl);
    expect(cut(on.edl)).toEqual(cut(PLAN));
    expect(on.omitted['c1.s8']).toBeUndefined();
  });

  it('refuses to take the last scene out', () => {
    const off = run([{ kind: 'set_scene_enabled', sceneId: 's2', enabled: false }]).edl;
    const r = applyOps(off, [{ kind: 'set_scene_enabled', sceneId: 's1', enabled: false }], ctx);
    expect(r).toEqual({ ok: false, error: 'Mindestens ein Satz muss bleiben.' });
  });
});

describe('set_logo', () => {
  it('replaces the logo instead of adding a second one', () => {
    const corner = run([{ kind: 'set_logo', mode: 'immer' }]).edl;
    const end = run([{ kind: 'set_logo', mode: 'ende' }], corner).edl;
    expect(end.overlays.filter((o) => o.kind === 'logo')).toMatchObject([{ placement: 'abspann' }]);
    const off = run([{ kind: 'set_logo', mode: 'aus' }], end).edl;
    expect(off.overlays.some((o) => o.kind === 'logo')).toBe(false);
  });
});

describe('outsideScope', () => {
  const verdict = (ops: VideoAiOp[], scene = 's1') => outsideScope(PLAN, run(ops).edl, scene, all);

  it('accepts what stays inside the scene', () => {
    expect(verdict([{ kind: 'remove_segment', unitId: 'c1.s6' }])).toBeNull();
    expect(verdict([{ kind: 'set_zoom', unitId: 'c1.s5', zoom: 'nah' }])).toBeNull();
  });

  it.each<[string, VideoAiOp]>([
    ['a sentence of another scene', { kind: 'remove_segment', unitId: 'c1.s8' }],
    ['the framing of another scene', { kind: 'set_zoom', unitId: 'c1.s8', zoom: 'nah' }],
    ['the hook', { kind: 'set_hook', unitId: 'c1.s8' }],
    ['the caption look', { kind: 'set_captions', enabled: false }],
    ['the logo', { kind: 'set_logo', mode: 'immer' }],
    ['the overlay of another scene', { kind: 'remove_overlay', index: 1 }],
  ])('refuses to change %s', (_name, op) => {
    expect(verdict([op])).toContain('nur für die Szene s1');
  });

  it('refuses an overlay that slides into the next scene with its sentence gone', () => {
    // c1.s7 is the last sentence of s1 and carries a title.
    expect(verdict([{ kind: 'remove_segment', unitId: 'c1.s7' }])).toBeTypeOf('string');
    expect(
      verdict([
        { kind: 'remove_segment', unitId: 'c1.s7' },
        { kind: 'remove_overlay', index: 0 },
      ])
    ).toBeNull();
  });
});

describe('history', () => {
  const first: StoredVideoAiVersion = {
    version: 1,
    edl: PLAN,
    summary: 'Erster Schnitt',
    omitted: {},
    rationale: null,
    createdAt: '',
  };
  const next = (
    base: StoredVideoAiVersion,
    ops: VideoAiOp[],
    round?: StoredVideoAiVersion['round']
  ): StoredVideoAiVersion => {
    const pinned = pinOverlayIds(base.edl, ops);
    const r = run(pinned, base.edl);
    return {
      ...first,
      version: base.version + 1,
      base: base.version,
      edl: r.edl,
      omitted: r.omitted,
      changes: toChanges(pinned),
      ...(round && { round }),
    };
  };

  const v2 = next(
    first,
    [
      { kind: 'remove_segment', unitId: 'c1.s5' },
      { kind: 'remove_segment', unitId: 'c1.s6' },
      { kind: 'set_logo', mode: 'ende' },
    ],
    { feedback: 'Kürzer', reply: 'Kürzer.', sceneId: null }
  );
  const v3 = next(v2, [{ kind: 'remove_overlay', index: 0 }]);
  const chain = chainTo([first, v2, v3], v3);
  const [shorter, logo] = v2.changes ?? [];

  it('groups sentences into one change and names the rest', () => {
    expect(v2.changes?.map((c) => c.label)).toEqual(['2 Sätze raus', 'Logo nur am Ende']);
  });

  it('takes two changes back independently, in either order', () => {
    const without = (...ids: string[]) => {
      const r = replay(chain, new Set(ids), units);
      if (!r.ok) throw new Error(r.error);
      return r.edl;
    };
    expect(without()).toEqual(v3.edl);
    const noLogo = without(logo.id);
    expect(noLogo.overlays.some((o) => o.kind === 'logo')).toBe(false);
    expect(cut(noLogo)).toEqual(cut(v3.edl));
    const longer = without(shorter.id);
    expect(cut(longer)).toEqual(cut(PLAN));
    expect(longer.overlays.some((o) => o.kind === 'logo')).toBe(true);
    // The overlay removed later stays removed, although nothing addresses it by index any more.
    expect(longer.overlays.some((o) => o.id === PLAN.overlays[0].id)).toBe(false);
    expect(cut(without(shorter.id, logo.id))).toEqual(cut(PLAN));
  });

  it('fails instead of breaking the plan when a later change needs the one taken back', () => {
    const back = next(v2, [{ kind: 'restore_unit', unitId: 'c1.s5' }]);
    const out = next(back, [{ kind: 'remove_segment', unitId: 'c1.s5' }]);
    const r = replay(
      chainTo([first, v2, back, out], out),
      new Set([(back.changes ?? [])[0].id]),
      units
    );
    expect(r.ok).toBe(false);
  });

  it('starts at the oldest version left once older ones are gone', () => {
    const short = chainTo([v2, v3], v3);
    expect(short.map((v) => v.version)).toEqual([2, 3]);
    expect(findChange(short, shorter.id)).toBeNull();
  });

  it('shows the rounds with what is taken back', () => {
    const undone = { ...v3, undone: [logo.id] };
    expect(conversationOf([first, v2, undone], undone)).toMatchObject([
      { version: 2, feedback: 'Kürzer', changes: [{ active: true }, { active: false }] },
    ]);
  });
});
