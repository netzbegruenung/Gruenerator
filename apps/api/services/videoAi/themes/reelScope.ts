/**
 * Which part of the material belongs to a reel. With several topics in one
 * upload every reel keeps the whole analysis, but the model only ever sees its
 * own topic; the person can still put a clip of another topic in by hand, and
 * from then on it belongs to the reel.
 */
import { type VideoAiEdl } from '@gruenerator/contracts';

import { type StoredVideoAiThemes } from '../projectTypes.js';

export interface ReelScope {
  units: ReadonlySet<string>;
  clips: ReadonlySet<string>;
}

/** Null = everything: one topic, all topics in one reel, or not answered yet. */
export function reelScope(
  themes: StoredVideoAiThemes | null | undefined,
  edl: VideoAiEdl | null = null
): ReelScope | null {
  if (!themes?.chosen || themes.list.every((t) => themes.chosen!.includes(t.id))) return null;
  const chosen = themes.list.filter((t) => themes.chosen!.includes(t.id));
  const units = new Set(chosen.flatMap((t) => t.unitIds));
  for (const id of edl?.scenes?.flatMap((s) => s.unitIds) ?? []) units.add(id);
  const clips = new Set(chosen.flatMap((t) => t.clipIds));
  for (const id of units) clips.add(id.split('.')[0]);
  for (const o of edl?.overlays ?? []) if (o.kind === 'broll') clips.add(o.clipId);
  return { units, clips };
}
