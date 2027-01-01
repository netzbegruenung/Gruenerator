/**
 * "Nur diese Szene": what a correction limited to one scene may touch. The
 * plans before and after are compared, not the operations, so an operation
 * that reaches further than its name says is caught as well.
 */
import { isDeepStrictEqual } from 'node:util';

import { type VideoAiEdl } from '@gruenerator/contracts';

import { ensureScenes, type PlanWithScenes } from './scenes.js';

/** Null when nothing outside the scene changed; otherwise what did, as a repair hint. */
export function outsideScope(
  before: VideoAiEdl,
  after: VideoAiEdl,
  sceneId: string,
  unitIds: Iterable<string>
): string | null {
  const known = [...unitIds];
  const a = ensureScenes(before, known);
  const b = ensureScenes(after, known);
  const scene = a.scenes.find((s) => s.id === sceneId);
  const sceneAfter = b.scenes.find((s) => s.id === sceneId);
  if (!scene || !sceneAfter) return `Die Szene ${sceneId} gibt es nicht.`;
  // A take swapped in from another scene belongs here now.
  const inside = new Set([...scene.unitIds, ...sceneAfter.unitIds]);
  const only = `Der Wunsch gilt nur für die Szene ${sceneId}:`;

  // Compared by what plays: a swapped take changes only which cut-out sentence
  // another scene lists, and nobody sees or hears that.
  const others = (plan: PlanWithScenes) => {
    const live = new Map(plan.segments.map((s) => [s.unitId, s]));
    return plan.scenes.map((s) =>
      s.id === sceneId
        ? s.id
        : { id: s.id, name: s.name, plays: s.unitIds.flatMap((id) => live.get(id) ?? []) }
    );
  };
  if (!isDeepStrictEqual(others(a), others(b))) {
    return `${only} Sätze und Reihenfolge der anderen Szenen müssen bleiben.`;
  }
  if (a.hook !== b.hook && (b.hook !== null || !inside.has(a.hook ?? ''))) {
    return `${only} Der Hook muss bleiben.`;
  }
  if (!isDeepStrictEqual(a.captions, b.captions)) {
    return `${only} Die Untertitel-Vorlage gilt für das ganze Reel.`;
  }
  if (!isDeepStrictEqual(a.music ?? null, b.music ?? null)) {
    return `${only} Musik gilt für das ganze Reel.`;
  }

  const fixesOutside = (plan: PlanWithScenes) =>
    (plan.captionFixes ?? []).filter((f) => !inside.has(f.unitId));
  if (!isDeepStrictEqual(fixesOutside(a), fixesOutside(b))) {
    return `${only} Untertitel anderer Szenen müssen bleiben.`;
  }

  const anchoredInside = (o: PlanWithScenes['overlays'][number]) =>
    'atUnit' in o && inside.has(o.atUnit);
  const wasInside = new Set(a.overlays.filter(anchoredInside).map((o) => o.id));
  const outside = (plan: PlanWithScenes) => plan.overlays.filter((o) => !anchoredInside(o));
  const escaped = outside(b).some((o) => wasInside.has(o.id));
  if (escaped || !isDeepStrictEqual(outside(a), outside(b))) {
    return `${only} Einblendungen anderer Szenen müssen bleiben, und keine darf dorthin wandern. Entferne sie, wenn ihr Satz wegfällt.`;
  }
  return null;
}
