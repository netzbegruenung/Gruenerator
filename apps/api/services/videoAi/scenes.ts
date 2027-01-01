/**
 * Scenes of a plan. A scene lists all its sentences in order, the ones cut out
 * included, so "in or out" and "where" are separate things: a sentence that
 * goes and comes back lands where it was, also after the person reordered.
 * `edl.segments` stays the cut the editor and the render read; it is always
 * the scenes one after the other, without what is out.
 */
import { type VideoAiEdl, type VideoAiScene, type VideoAiSegment } from '@gruenerator/contracts';

import { pulledHook, spokenBefore } from './transcriptUnits.js';

/** The one scene of a plan that was stored without any. */
export const WHOLE_REEL_NAME = 'Reel';

export type PlanWithScenes = VideoAiEdl & { scenes: VideoAiScene[] };

/** A sentence into its spoken place: behind the last one said before it, never before the hook. */
export function placeSpoken(
  scenes: readonly VideoAiScene[],
  unitId: string,
  hook: string | null
): VideoAiScene[] {
  let after: { scene: number; unitId: string } | null = null;
  scenes.forEach((scene, i) => {
    for (const id of scene.unitIds) {
      if (id === hook || !spokenBefore(id, unitId)) continue;
      if (after === null || spokenBefore(after.unitId, id)) after = { scene: i, unitId: id };
    }
  });
  const target = after as { scene: number; unitId: string } | null;
  return scenes.map((scene, i) => {
    if (i !== (target?.scene ?? 0)) return scene;
    const unitIds = [...scene.unitIds];
    const at = target
      ? unitIds.indexOf(target.unitId) + 1
      : hook !== null && unitIds[0] === hook
        ? 1
        : 0;
    unitIds.splice(at, 0, unitId);
    return { ...scene, unitIds };
  });
}

function hookThenSpoken(unitIds: readonly string[], hook: string | null): string[] {
  const rest = unitIds.filter((id) => id !== hook);
  rest.sort((a, b) => (spokenBefore(a, b) ? -1 : spokenBefore(b, a) ? 1 : 0));
  return hook !== null && unitIds.includes(hook) ? [hook, ...rest] : rest;
}

/**
 * The plan with scenes, overlay ids and an explicit hook. Plans stored before
 * scenes become one scene; sentences no scene knows yet (a clip added later)
 * go to their spoken place. `unitIds` = every footage sentence in recording order.
 */
export function ensureScenes(edl: VideoAiEdl, unitIds: Iterable<string>): PlanWithScenes {
  const inCut = edl.segments.map((s) => s.unitId);
  const hook = edl.hook === null ? null : (edl.hook ?? pulledHook(inCut));
  let scenes: VideoAiScene[] = edl.scenes
    ? edl.scenes.map((s) => ({ ...s }))
    : [{ id: 's1', name: WHOLE_REEL_NAME, unitIds: hookThenSpoken(inCut, hook) }];
  const known = new Set(scenes.flatMap((s) => s.unitIds));
  for (const id of unitIds) {
    if (known.has(id)) continue;
    known.add(id);
    scenes = placeSpoken(scenes, id, hook);
  }
  const taken = new Set(edl.overlays.flatMap((o) => (o.id ? [o.id] : [])));
  return {
    ...edl,
    hook,
    scenes,
    overlays: edl.overlays.map((o, i) => {
      if (o.id) return o;
      let id = `o${i}`;
      while (taken.has(id)) id = `${id}x`;
      taken.add(id);
      return { ...o, id };
    }),
  };
}

/** The cut: every sentence that is in, in scene order. */
export function segmentsInOrder(
  scenes: readonly VideoAiScene[],
  live: ReadonlyMap<string, VideoAiSegment>
): VideoAiSegment[] {
  return scenes.flatMap((s) =>
    s.unitIds.flatMap((id) => {
      const segment = live.get(id);
      return segment ? [segment] : [];
    })
  );
}

export function sceneOf(scenes: readonly VideoAiScene[], unitId: string): VideoAiScene | null {
  return scenes.find((s) => s.unitIds.includes(unitId)) ?? null;
}
