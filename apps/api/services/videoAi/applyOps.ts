/**
 * One correction round on a plan, without a model: the ops of
 * contracts/videoAi.ts in a fixed order. Sentence changes first (addressed by
 * unit id, so their order within the round does not matter; then `set_hook`,
 * then the person's own moves), then overlay changes (addressed by id, or by
 * index in the plan before the round). The order of the cut is that of the
 * scenes (scenes.ts): spoken order with the hook in front, unless the person
 * moved something.
 * Overlays are anchored by unit id and keep their sentence: removing the
 * sentence under an overlay moves it to the next surviving one.
 *
 * The result is NOT validated here — the caller runs validateEdl, exactly as
 * for the first cut, so a round can never produce what the first cut may not.
 */
import {
  VIDEO_AI_CAPTION_LOOKS,
  videoAiOverlaySchema,
  type VideoAiEdl,
  type VideoAiOp,
  type VideoAiScene,
  type VideoAiSegment,
} from '@gruenerator/contracts';

import { correctCaption } from './captionMatch.js';
import { ensureScenes, placeSpoken, segmentsInOrder, type PlanWithScenes } from './scenes.js';
import { type TranscriptUnit } from './transcriptUnits.js';

export type OpsResult =
  { ok: true; edl: PlanWithScenes; omitted: Record<string, string> } | { ok: false; error: string };

export interface OpsContext {
  units: ReadonlyMap<string, TranscriptUnit>;
  /** The sentences of this reel's topics; missing = all of `units`. */
  reelUnitIds?: readonly string[];
  /** The "Rausgeschnitten" list of the plan before the round. */
  omitted: Readonly<Record<string, string>>;
  /** Reason the round gives for a sentence it takes out. */
  removedReason: string;
}

/** `videoAiEdlSchema.captionFixes`. */
const MAX_CAPTION_FIXES = 200;
/** `applyVideoAiOpsBodySchema.summary`. */
const MAX_SUMMARY_CHARS = 80;
const NEW_SCENE_NAME = 'Neue Szene';

/** What an op did, as a version label says it. */
function opLabel(op: VideoAiOp): string {
  switch (op.kind) {
    case 'remove_segment':
      return 'Satz entfernt';
    case 'restore_unit':
      return 'Satz zurückgeholt';
    case 'set_hook':
      return op.unitId === null ? 'Hook entfernt' : 'Hook geändert';
    case 'swap_take':
      return 'Anderen Anlauf genommen';
    case 'set_framing':
      return 'Ausschnitt geändert';
    case 'set_zoom':
      return 'Zoom geändert';
    case 'add_overlay':
      return 'Einblendung ergänzt';
    case 'update_overlay':
      return 'Einblendung geändert';
    case 'remove_overlay':
      return 'Einblendung entfernt';
    case 'set_captions':
      if (!op.enabled) return 'Untertitel aus';
      return op.template
        ? `Untertitel-Vorlage: ${VIDEO_AI_CAPTION_LOOKS[op.template].label}`
        : 'Untertitel an';
    case 'set_music':
      return op.music ? 'Musik geändert' : 'Musik entfernt';
    case 'set_caption_text':
    case 'correct_caption':
      return 'Untertitel korrigiert';
    case 'set_hook_title':
      return 'Titel geändert';
    case 'move_unit':
      return 'Satz verschoben';
    case 'move_scene':
      return 'Szene verschoben';
    case 'set_scene_enabled':
      return op.enabled ? 'Szene zurückgeholt' : 'Szene entfernt';
    case 'set_logo':
      return op.mode === 'aus'
        ? 'Logo entfernt'
        : op.mode === 'ende'
          ? 'Logo nur am Ende'
          : 'Logo durchgehend';
  }
}

/** Every change of a round once, as far as the label has room. */
export function summarizeOps(ops: readonly VideoAiOp[]): string {
  let summary = '';
  for (const label of new Set(ops.map(opLabel))) {
    const next = summary ? `${summary}, ${label}` : label;
    if (next.length <= MAX_SUMMARY_CHARS) summary = next;
  }
  return summary;
}

/** Moves `items[from]` one place past the next item `counts` accepts; null when there is none. */
function moved<T>(
  items: readonly T[],
  from: number,
  direction: 'earlier' | 'later',
  counts: (item: T) => boolean
): T[] | null {
  const step = direction === 'earlier' ? -1 : 1;
  let to = from + step;
  while (to >= 0 && to < items.length && !counts(items[to])) to += step;
  if (to < 0 || to >= items.length) return null;
  const next = [...items];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

/** Position of the overlay an op means, -1 when it is gone. */
export function overlayAt(
  edl: Pick<VideoAiEdl, 'overlays'>,
  op: { overlayId?: string | null | undefined; index?: number | null | undefined }
): number {
  if (op.overlayId) return edl.overlays.findIndex((o) => o.id === op.overlayId);
  const index = op.index ?? -1;
  return index < edl.overlays.length ? index : -1;
}

/**
 * A whole clip put in by the person is a part of its own, not more sentences of
 * the scene it would be spoken in. Unless one of the scenes is that clip already.
 */
function withOwnScene(
  scenes: readonly VideoAiScene[],
  unitId: string,
  live: ReadonlyMap<string, VideoAiSegment>,
  hook: string | null,
  ctx: OpsContext
): VideoAiScene[] {
  const clipOf = (id: string) => ctx.units.get(id)?.clipId;
  const clipId = clipOf(unitId);
  const inClip = (id: string) => clipOf(id) === clipId;
  // In the cut, or left out of it with a reason: it has its place already.
  const placed = [...live.keys(), ...Object.keys(ctx.omitted)].some(inClip);
  if (clipId === undefined || placed || scenes.some((s) => s.unitIds.every(inClip))) {
    return [...scenes];
  }
  const others = scenes
    .map((s) => ({ ...s, unitIds: s.unitIds.filter((id) => !inClip(id)) }))
    .filter((s) => s.unitIds.length > 0);
  const listed = placeSpoken(others, unitId, hook);
  const near = listed.findIndex((s) => s.unitIds.includes(unitId));
  const at = listed[near].unitIds[0] === unitId ? near : near + 1;
  const free = (taken: readonly string[], make: (n: number) => string): string => {
    let n = 1;
    while (taken.includes(make(n))) n++;
    return make(n);
  };
  const own: VideoAiScene = {
    id: free(
      scenes.map((s) => s.id),
      (n) => `s${n}`
    ),
    name: free(
      scenes.map((s) => s.name),
      (n) => (n === 1 ? NEW_SCENE_NAME : `${NEW_SCENE_NAME} ${n}`)
    ),
    unitIds: [...ctx.units.keys()].filter(inClip),
  };
  return [...others.slice(0, at), own, ...others.slice(at)];
}

export function applyOps(
  stored: VideoAiEdl,
  ops: readonly VideoAiOp[],
  ctx: OpsContext
): OpsResult {
  const edl = ensureScenes(stored, ctx.reelUnitIds ?? ctx.units.keys());
  const omitted: Record<string, string> = { ...ctx.omitted };
  const originalOrder = edl.segments.map((s) => s.unitId);
  const live = new Map<string, VideoAiSegment>(edl.segments.map((s) => [s.unitId, { ...s }]));
  let scenes = edl.scenes;
  let hook = edl.hook ?? null;
  const missing = (unitId: string) =>
    ({ ok: false, error: `${unitId} ist nicht im Schnitt.` }) as const;

  for (const op of ops) {
    if (op.kind === 'restore_unit' && op.ownScene)
      scenes = withOwnScene(scenes, op.unitId, live, hook, ctx);
  }
  for (const op of ops) {
    if (op.kind === 'remove_segment') {
      if (!live.delete(op.unitId)) return missing(op.unitId);
      omitted[op.unitId] = ctx.removedReason;
    } else if (op.kind === 'restore_unit') {
      if (!ctx.units.has(op.unitId)) return { ok: false, error: `${op.unitId} gibt es nicht.` };
      if (live.has(op.unitId)) continue;
      // From another topic: no scene lists it yet.
      if (!scenes.some((s) => s.unitIds.includes(op.unitId))) {
        scenes = placeSpoken(scenes, op.unitId, hook);
      }
      live.set(op.unitId, { unitId: op.unitId, framing: null, zoom: 'normal' });
      delete omitted[op.unitId];
    } else if (op.kind === 'swap_take') {
      const segment = live.get(op.unitId);
      if (!segment) return missing(op.unitId);
      if (!ctx.units.has(op.withUnitId)) {
        return { ok: false, error: `${op.withUnitId} gibt es nicht.` };
      }
      if (live.has(op.withUnitId)) {
        return { ok: false, error: `${op.withUnitId} ist schon im Schnitt.` };
      }
      // The other take says the same thing: it takes the place of this one.
      const { unitId, withUnitId } = op;
      scenes = scenes.map((s) => ({
        ...s,
        unitIds: s.unitIds.map((id) =>
          id === unitId ? withUnitId : id === withUnitId ? unitId : id
        ),
      }));
      live.delete(unitId);
      live.set(withUnitId, { ...segment, unitId: withUnitId });
      omitted[unitId] = ctx.removedReason;
      delete omitted[withUnitId];
      if (hook === unitId) hook = withUnitId;
    } else if (op.kind === 'set_framing' || op.kind === 'set_zoom') {
      const segment = live.get(op.unitId);
      if (!segment) return missing(op.unitId);
      live.set(
        op.unitId,
        op.kind === 'set_framing'
          ? { ...segment, framing: op.framing, framingManual: true }
          : { ...segment, zoom: op.zoom }
      );
    } else if (op.kind === 'set_scene_enabled') {
      const scene = scenes.find((s) => s.id === op.sceneId);
      if (!scene) return { ok: false, error: 'Diese Szene gibt es nicht.' };
      const inCut = scene.unitIds.flatMap((id) => live.get(id) ?? []);
      if (op.enabled === inCut.length > 0) continue;
      if (op.enabled) {
        const parked = (scene.parked ?? []).filter((s) => scene.unitIds.includes(s.unitId));
        if (parked.length === 0) {
          return { ok: false, error: 'Hol die Sätze dieser Szene einzeln zurück.' };
        }
        for (const segment of parked) {
          live.set(segment.unitId, segment);
          delete omitted[segment.unitId];
        }
      } else {
        for (const { unitId } of inCut) {
          live.delete(unitId);
          omitted[unitId] = ctx.removedReason;
        }
      }
      scenes = scenes.map((s) =>
        s.id === scene.id ? { ...s, parked: op.enabled ? null : inCut } : s
      );
    }
  }
  if (live.size === 0) return { ok: false, error: 'Mindestens ein Satz muss bleiben.' };

  // After the other sentence ops, so a sentence restored in the same round
  // can be the hook. The last one wins.
  let setHook: Extract<VideoAiOp, { kind: 'set_hook' }> | null = null;
  for (const op of ops) if (op.kind === 'set_hook') setHook = op;
  if (setHook && setHook.unitId !== null && !live.has(setHook.unitId)) {
    return missing(setHook.unitId);
  }
  const nextHook = setHook ? setHook.unitId : hook !== null && live.has(hook) ? hook : null;
  if (nextHook !== hook) {
    // The old hook goes back to where it was said, the new one to the front.
    const without = (id: string) =>
      scenes.map((s) => ({ ...s, unitIds: s.unitIds.filter((u) => u !== id) }));
    if (hook !== null) scenes = placeSpoken(without(hook), hook, null);
    if (nextHook !== null) {
      const front = without(nextHook);
      const opening = Math.max(
        0,
        front.findIndex((s) => s.unitIds.some((id) => live.has(id)))
      );
      scenes = front.map((s, i) =>
        i === opening ? { ...s, unitIds: [nextHook, ...s.unitIds] } : s
      );
    }
    scenes = scenes.filter((s) => s.unitIds.length > 0);
    hook = nextHook;
  }

  let reordered = setHook !== null;
  for (const op of ops) {
    if (op.kind === 'move_unit') {
      const scene = scenes.find((s) => s.unitIds.includes(op.unitId));
      if (!scene || !live.has(op.unitId)) return missing(op.unitId);
      const from = scene.unitIds.indexOf(op.unitId);
      const unitIds = moved(scene.unitIds, from, op.direction, (id) => live.has(id));
      if (!unitIds) return { ok: false, error: 'Weiter geht es in dieser Szene nicht.' };
      scenes = scenes.map((s) => (s.id === scene.id ? { ...s, unitIds } : s));
    } else if (op.kind === 'move_scene') {
      const from = scenes.findIndex((s) => s.id === op.sceneId);
      if (from < 0) return { ok: false, error: 'Diese Szene gibt es nicht.' };
      const next = moved(scenes, from, op.direction, () => true);
      if (!next) return { ok: false, error: 'Weiter lässt sich die Szene nicht verschieben.' };
      scenes = next;
    } else continue;
    reordered = true;
  }

  const segments = segmentsInOrder(scenes, live);
  if (hook !== segments[0].unitId) hook = null;
  const find = (unitId: string) => segments.findIndex((s) => s.unitId === unitId);

  // Existing overlays follow their sentence (or the take swapped in for it);
  // a removed one hands over to the next surviving sentence of the old order,
  // or the last segment.
  const swapped = new Map<string, string>();
  for (const op of ops) if (op.kind === 'swap_take') swapped.set(op.unitId, op.withUnitId);
  const surviving = (unitId: string): string => {
    for (let i = Math.max(0, originalOrder.indexOf(unitId)); i < originalOrder.length; i++) {
      const id = swapped.get(originalOrder[i]) ?? originalOrder[i];
      if (find(id) >= 0) return id;
    }
    return segments[segments.length - 1].unitId;
  };
  // The opening title belongs to the opening, not to its sentence: when
  // set_hook, a move or a sentence added in front puts another unit first, it
  // moves to the new first one. When its sentence goes, `surviving` decides.
  const opening = swapped.get(originalOrder[0]) ?? originalOrder[0];
  const openingChanged = segments[0].unitId !== opening && (reordered || find(opening) >= 0);
  const follow = (o: VideoAiEdl['overlays'][number], unitId: string): string =>
    openingChanged && o.kind === 'titel' && o.preset === 'hook' && unitId === originalOrder[0]
      ? segments[0].unitId
      : surviving(unitId);

  const removed = new Set<number>();
  const updated = new Map<number, VideoAiEdl['overlays'][number]>();
  for (const op of ops) {
    if (op.kind !== 'remove_overlay' && op.kind !== 'update_overlay') continue;
    const index = overlayAt(edl, op);
    if (index < 0) {
      return { ok: false, error: `Einblendung ${op.index ?? ''} gibt es nicht.` };
    }
    if (op.kind === 'remove_overlay') {
      removed.add(index);
      continue;
    }
    const before = edl.overlays[index];
    const merged = videoAiOverlaySchema.safeParse({ ...before, ...op.overlay, id: before.id });
    if (!merged.success) {
      return {
        ok: false,
        error: `Einblendung ${index}: ${merged.error.issues.map((x) => `${x.path.join('.')} ${x.message}`).join('; ')}`,
      };
    }
    // Moved by the round: it stays where it was put.
    updated.set(index, merged.data);
    if ('atUnit' in op.overlay) continue;
    const o = merged.data;
    if ('atUnit' in o) updated.set(index, { ...o, atUnit: follow(o, o.atUnit) });
  }
  const overlays: VideoAiEdl['overlays'] = [];
  // A text or image overlay whose sentence is gone does not stack on a sentence that already
  // carries one: both would start together. It lost its sentence, so it goes.
  const counted = (o: VideoAiEdl['overlays'][number]): boolean =>
    o.kind === 'titel' || o.kind === 'asset';
  const isDirect = (unitId: string): boolean => find(unitId) >= 0 || swapped.has(unitId);
  const carried = new Set<string>();
  edl.overlays.forEach((o, i) => {
    if (removed.has(i) || !counted(o) || !('atUnit' in o) || !isDirect(o.atUnit)) return;
    carried.add(follow(o, o.atUnit));
  });
  edl.overlays.forEach((o, i) => {
    if (removed.has(i)) return;
    const replacement = updated.get(i);
    if (replacement) overlays.push(replacement);
    else if (!('atUnit' in o)) overlays.push(o);
    else {
      const target = follow(o, o.atUnit);
      if (counted(o) && !isDirect(o.atUnit)) {
        if (carried.has(target)) return;
        carried.add(target);
      }
      overlays.push({ ...o, atUnit: target });
    }
  });
  for (const op of ops) if (op.kind === 'add_overlay') overlays.push(op.overlay);
  // The chosen hook title replaces only the text; the text then runs through
  // validateEdl like any other title (numbers, quotes, clickbait).
  for (const op of ops) {
    if (op.kind !== 'set_hook_title') continue;
    const i = overlays.findIndex((o) => o.kind === 'titel' && o.preset === 'hook');
    if (i < 0) return { ok: false, error: 'Im Schnitt gibt es keinen Hook-Titel.' };
    const o = overlays[i];
    if (o.kind === 'titel') overlays[i] = { ...o, text: op.text };
  }
  for (const op of ops) {
    if (op.kind !== 'set_logo') continue;
    const others = overlays.filter((o) => o.kind !== 'logo');
    overlays.splice(0, overlays.length, ...others);
    if (op.mode === 'aus') continue;
    const placement = op.mode === 'immer' ? 'ecke' : 'abspann';
    const same = edl.overlays.find((o) => o.kind === 'logo' && o.placement === placement);
    overlays.push(same ?? { id: 'logo', kind: 'logo', placement });
  }

  let captions = edl.captions;
  let music = edl.music ?? null;
  let captionFixes = [...(edl.captionFixes ?? [])];
  for (const op of ops) {
    if (op.kind === 'set_captions') {
      captions = { enabled: op.enabled, template: op.template ?? captions.template ?? null };
    } else if (op.kind === 'set_music') {
      music = op.music;
    } else if (op.kind === 'set_caption_text') {
      const unit = ctx.units.get(op.unitId);
      if (!unit?.words.some((w) => Math.abs(w.start - op.start) < 0.01)) {
        return {
          ok: false,
          error: `Bei ${op.start.toFixed(2)} s in ${op.unitId} steht kein Wort.`,
        };
      }
      captionFixes = captionFixes.filter(
        (f) => !(f.unitId === op.unitId && Math.abs(f.start - op.start) < 0.01)
      );
      captionFixes.push({ unitId: op.unitId, start: op.start, text: op.text });
    } else if (op.kind === 'correct_caption') {
      const unit = ctx.units.get(op.unitId);
      if (!unit || find(op.unitId) < 0) {
        return { ok: false, error: `${op.unitId} ist nicht im Schnitt.` };
      }
      const corrected = correctCaption(unit, captionFixes, op.from, op.to);
      if (!corrected.ok) return corrected;
      captionFixes = corrected.fixes;
    }
  }
  if (captionFixes.length > MAX_CAPTION_FIXES) {
    return { ok: false, error: 'Mehr Untertitel-Korrekturen gehen in diesem Schnitt nicht.' };
  }

  return {
    ok: true,
    edl: { ...edl, segments, scenes, hook, overlays, captions, music, captionFixes },
    omitted,
  };
}
