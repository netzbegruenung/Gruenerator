/**
 * Checks a cut plan before anyone sees it. The schema guarantees shape; this
 * guarantees meaning — above all that the cut does not put words into
 * someone's mouth (Sinntreue):
 *
 *   - Only whole units, each at most once.
 *   - Spoken order, except that the first segment may be pulled forward as the
 *     hook. Measured 2026-11-10: the good plans move exactly one unit up front;
 *     the one that also shuffled the introduction backwards is caught here.
 *   - Numbers on screen must have been said or be in the briefing, and quoted
 *     text („…“) must have been said verbatim. The model writes no facts.
 *
 * Error strings are German on purpose: they go back to the model verbatim as
 * the repair turn (aiObject `validate`) and are shown to the person when the
 * repair fails too.
 */
import { type VideoAiEdl, type VideoAiOverlay } from '@gruenerator/contracts';

import { isClickbait } from './hookTitles.js';
import { normalizeText, numbersIn, quotesIn } from './textChecks.js';
import { buildTimeline, type Timeline } from './timeline.js';
import { spokenBefore, type TranscriptUnit } from './transcriptUnits.js';

export interface ValidationClip {
  id: string;
  role: 'footage' | 'broll';
  duration: number;
}

export interface ValidationAsset {
  id: string;
  kind: 'image' | 'logo' | 'audio';
}

export interface ValidationContext {
  units: ReadonlyMap<string, TranscriptUnit>;
  clips: readonly ValidationClip[];
  assets: readonly ValidationAsset[];
  /** Null in correction rounds: there the person decides the length. */
  target: { minSeconds: number; maxSeconds: number } | null;
  /** Briefing texts the person wrote; numbers there may appear on screen. */
  briefTexts: readonly string[];
}

export type ValidationResult = { ok: true; timeline: Timeline } | { ok: false; errors: string[] };

export const LENGTH_TOLERANCE = 0.15;

export interface ValidateOptions {
  /**
   * The plan before an edit. The overlay rules added later (density, gap, clickbait) then block
   * only what the edit ADDS, so a plan stored before them can still be edited.
   */
  baseline?: VideoAiEdl;
}

export function validateEdl(
  edl: VideoAiEdl,
  ctx: ValidationContext,
  options: ValidateOptions = {}
): ValidationResult {
  const errors: string[] = [];
  const clipById = new Map(ctx.clips.map((c) => [c.id, c]));

  const unitErrors = checkUnits(edl, ctx, clipById);
  errors.push(...unitErrors);

  // Order and length need valid units; reporting them on top of a broken id
  // would only confuse the repair turn.
  let timeline: Timeline | null = null;
  if (unitErrors.length === 0) {
    errors.push(...checkOrder(edl));
    timeline = buildTimeline({
      unitIds: edl.segments.map((s) => s.unitId),
      units: ctx.units,
      clipDurations: new Map(ctx.clips.map((c) => [c.id, c.duration])),
    });
    if (ctx.target) errors.push(...checkLength(timeline.duration, ctx.target));
  }

  errors.push(...checkOverlays(edl, ctx, clipById));
  errors.push(...newOverlayRuleErrors(edl, ctx, timeline, options.baseline));
  errors.push(...checkMusic(edl, ctx));

  if (errors.length > 0 || timeline === null) return { ok: false, errors };
  return { ok: true, timeline };
}

function checkUnits(
  edl: VideoAiEdl,
  ctx: ValidationContext,
  clipById: ReadonlyMap<string, ValidationClip>
): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const { unitId } of edl.segments) {
    const unit = ctx.units.get(unitId);
    if (!unit) {
      errors.push(`Satz ${unitId} gibt es nicht. Verwende nur IDs aus dem Rohmaterial.`);
      continue;
    }
    if (clipById.get(unit.clipId)?.role !== 'footage') {
      errors.push(`Satz ${unitId} stammt aus B-Roll. B-Roll nur als Overlay "broll" einsetzen.`);
    }
    if (seen.has(unitId)) errors.push(`Satz ${unitId} kommt doppelt vor.`);
    seen.add(unitId);
  }
  return errors;
}

function checkScenes(
  scenes: NonNullable<VideoAiEdl['scenes']>,
  segments: VideoAiEdl['segments']
): string[] {
  const listed = scenes.flatMap((s) => s.unitIds);
  if (new Set(listed).size !== listed.length) return ['Szenen: Ein Satz steht in zwei Szenen.'];
  const inCut = new Set(segments.map((s) => s.unitId));
  const planned = listed.filter((id) => inCut.has(id));
  return planned.length === segments.length && planned.every((id, i) => id === segments[i].unitId)
    ? []
    : ['Szenen: Der Schnitt folgt nicht der Reihenfolge der Szenen.'];
}

function checkOrder(edl: VideoAiEdl): string[] {
  if (edl.hook && edl.hook !== edl.segments[0].unitId) {
    return [
      `Hook: ${edl.hook} ist als Hook genannt, steht aber nicht an erster Stelle. ` +
        'Der Hook muss das erste Stück sein.',
    ];
  }
  // A plan with scenes carries its order there, and only the person can change
  // it: `applyOps` builds the cut from the scenes, the model has no move op, and
  // its first cut is checked before it gets scenes.
  if (edl.scenes) return checkScenes(edl.scenes, edl.segments);
  const rest = edl.segments.slice(1).map((s) => s.unitId);
  for (let i = 1; i < rest.length; i++) {
    if (spokenBefore(rest[i], rest[i - 1])) {
      return [
        `Reihenfolge: ${rest[i]} steht hinter ${rest[i - 1]}, wurde aber früher gesagt. ` +
          'Nur der erste Satz (Hook) darf vorgezogen werden, alle anderen bleiben in gesprochener Reihenfolge.',
      ];
    }
  }
  return [];
}

function checkLength(
  duration: number,
  target: { minSeconds: number; maxSeconds: number }
): string[] {
  const min = target.minSeconds * (1 - LENGTH_TOLERANCE);
  const max = target.maxSeconds * (1 + LENGTH_TOLERANCE);
  if (duration < min) {
    return [`Zu kurz: ${duration.toFixed(1)} s, Ziel ${target.minSeconds}–${target.maxSeconds} s.`];
  }
  if (duration > max) {
    return [
      `Zu lang: ${duration.toFixed(1)} s, Ziel ${target.minSeconds}–${target.maxSeconds} s. Lass weniger wichtige Sätze weg.`,
    ];
  }
  return [];
}

function checkOverlays(
  edl: VideoAiEdl,
  ctx: ValidationContext,
  clipById: ReadonlyMap<string, ValidationClip>
): string[] {
  const errors: string[] = [];
  const assetById = new Map(ctx.assets.map((a) => [a.id, a]));
  const spoken = ctx.briefTexts.concat([...ctx.units.values()].map((u) => u.text));
  const spokenNumbers = new Set(spoken.flatMap(numbersIn));
  const spokenText = spoken.map(normalizeText).join(' ');
  let lowerThirds = 0;
  const logoPlacements = new Set<string>();

  edl.overlays.forEach((o: VideoAiOverlay, i) => {
    const label = `Overlay ${i + 1} (${o.kind})`;
    if ('atUnit' in o && !edl.segments.some((s) => s.unitId === o.atUnit)) {
      errors.push(`${label}: ${o.atUnit} ist nicht im Schnitt.`);
    }
    if (o.kind === 'titel') {
      for (const n of numbersIn(o.text)) {
        if (!spokenNumbers.has(n)) {
          errors.push(`${label}: Die Zahl ${n} wurde weder gesagt noch im Briefing genannt.`);
        }
      }
      for (const q of quotesIn(o.text)) {
        if (!spokenText.includes(normalizeText(q))) {
          errors.push(`${label}: Das Zitat „${q}“ wurde so nicht gesagt.`);
        }
      }
    } else if (o.kind === 'bauchbinde') {
      lowerThirds++;
    } else if (o.kind === 'asset') {
      const asset = assetById.get(o.assetId);
      if (!asset || asset.kind === 'audio') {
        errors.push(`${label}: Bild ${o.assetId} gibt es nicht.`);
      }
    } else if (o.kind === 'broll') {
      const clip = clipById.get(o.clipId);
      if (!clip || clip.role !== 'broll') {
        errors.push(`${label}: ${o.clipId} ist kein B-Roll-Clip.`);
      } else if (o.sourceStart + o.durationSeconds > clip.duration + 0.05) {
        errors.push(`${label}: ${o.clipId} ist nur ${clip.duration.toFixed(1)} s lang.`);
      }
    } else if (o.kind === 'logo') {
      if (logoPlacements.has(o.placement)) errors.push(`${label}: Logo "${o.placement}" doppelt.`);
      logoPlacements.add(o.placement);
    }
  });

  if (lowerThirds > 1) errors.push('Höchstens eine Bauchbinde.');
  return errors;
}

/** Cap of 3 per 60 s window; a video under a minute is one window. */
export const OVERLAY_MIN_ALLOWED = 3;
export const OVERLAYS_PER_MINUTE = 3;
export const OVERLAY_MIN_GAP_SECONDS = 1.2;

/** Text and image overlays per 60 s of output, and the air between two of them. */
interface OverlayRuleFindings {
  clickbait: string[];
  /** Number of counted overlays when it exceeds the cap. */
  count: { message: string; n: number } | null;
  /** Number of counted overlays, over the cap or not. */
  counted: number;
  /** Each gap message with the indices (in `edl.overlays`) of the two overlays it is about. */
  gaps: { message: string; pair: [number, number] }[];
}

function overlayRuleFindings(edl: VideoAiEdl, timeline: Timeline | null): OverlayRuleFindings {
  const found: OverlayRuleFindings = { clickbait: [], count: null, counted: 0, gaps: [] };
  edl.overlays.forEach((o, i) => {
    if (o.kind === 'titel' && isClickbait(o.text)) {
      found.clickbait.push(`Overlay ${i + 1} (${o.kind}): Der Titel klingt reißerisch.`);
    }
  });
  if (!timeline) return found;
  const unitStart = new Map<number, number>();
  for (const p of timeline.pieces) {
    if (!unitStart.has(p.segmentIndex)) unitStart.set(p.segmentIndex, p.outStart);
  }
  const shown: { label: string; index: number; start: number; end: number }[] = [];
  edl.overlays.forEach((o, i) => {
    if (o.kind !== 'titel' && o.kind !== 'asset') return;
    const index = edl.segments.findIndex((s) => s.unitId === o.atUnit);
    const start = unitStart.get(index);
    // A segment without pieces has no output time; nothing to measure.
    if (start === undefined) return;
    shown.push({
      label: `Overlay ${i + 1} (${o.kind})`,
      index: i,
      start,
      end: start + o.durationSeconds,
    });
  });
  const allowed = Math.max(
    OVERLAY_MIN_ALLOWED,
    Math.ceil((OVERLAYS_PER_MINUTE * timeline.duration) / 60)
  );
  found.counted = shown.length;
  if (shown.length > allowed) {
    found.count = {
      n: shown.length,
      message: `Höchstens ${allowed} Einblendungen bei ${Math.round(timeline.duration)} s Video, nicht ${shown.length}.`,
    };
  }
  shown.sort((a, b) => a.start - b.start);
  for (let i = 1; i < shown.length; i++) {
    if (shown[i].start - shown[i - 1].end < OVERLAY_MIN_GAP_SECONDS - 1e-6) {
      found.gaps.push({
        message: `${shown[i].label}: zu dicht an der vorigen Einblendung (mindestens 1,2 s Abstand).`,
        pair: [shown[i - 1].index, shown[i].index],
      });
    }
  }
  return found;
}

const withoutLabel = (message: string): string => message.replace(/^Overlay \d+ \([a-z]+\): /, '');

function newOverlayRuleErrors(
  edl: VideoAiEdl,
  ctx: ValidationContext,
  timeline: Timeline | null,
  baselineEdl: VideoAiEdl | undefined
): string[] {
  const now = overlayRuleFindings(edl, timeline);
  const flat = (f: OverlayRuleFindings): string[] => [
    ...f.clickbait,
    ...(f.count ? [f.count.message] : []),
    ...f.gaps.map((g) => g.message),
  ];
  if (!baselineEdl) return flat(now);

  let before: OverlayRuleFindings;
  try {
    const baselineTimeline = buildTimeline({
      unitIds: baselineEdl.segments.map((s) => s.unitId),
      units: ctx.units,
      clipDurations: new Map(ctx.clips.map((c) => [c.id, c.duration])),
    });
    before = overlayRuleFindings(baselineEdl, baselineTimeline);
  } catch {
    before = overlayRuleFindings(baselineEdl, null);
  }
  // Clickbait: multiset difference on the message without its overlay number: what was already
  // wrong stays.
  const allowedLeft = new Map<string, number>();
  for (const m of before.clickbait.map(withoutLabel)) {
    allowedLeft.set(m, (allowedLeft.get(m) ?? 0) + 1);
  }
  const errors: string[] = [];
  for (const m of now.clickbait) {
    const key = withoutLabel(m);
    const left = allowedLeft.get(key) ?? 0;
    if (left > 0) allowedLeft.set(key, left - 1);
    else errors.push(m);
  }
  // Gaps: only when the edit added one of the two overlays or changed its own placement. A pure
  // time shift from removing or reordering sentences is not the edit's overlay change.
  const touched = touchedOverlays(edl, baselineEdl);
  for (const g of now.gaps) {
    if (touched.has(g.pair[0]) || touched.has(g.pair[1])) errors.push(g.message);
  }
  // Count: only when the edit adds overlays and the result is over its cap. A shorter cut lowers
  // the cap without the edit having added anything.
  if (now.count && now.counted > before.counted) errors.push(now.count.message);
  return errors;
}

/** What an overlay shows, apart from where and how long. */
function overlayContentKey(o: VideoAiOverlay): string {
  const {
    atUnit: _a,
    durationSeconds: _d,
    ...content
  } = o as VideoAiOverlay & {
    atUnit?: string;
    durationSeconds?: number;
  };
  return JSON.stringify(content);
}

/**
 * Indices of text and image overlays that are new in `edl` or whose own anchor or duration
 * differs from the baseline overlay with the same content. Overlays have no id, so identity is
 * the content; an exact match (same anchor and duration) is taken first.
 */
function touchedOverlays(edl: VideoAiEdl, baselineEdl: VideoAiEdl): Set<number> {
  const counted = (o: VideoAiOverlay): boolean => o.kind === 'titel' || o.kind === 'asset';
  const pool = baselineEdl.overlays.filter(counted).map((o) => ({ o, used: false }));
  const place = (o: VideoAiOverlay): string =>
    `${(o as { atUnit?: string }).atUnit}|${(o as { durationSeconds?: number }).durationSeconds}`;
  const touched = new Set<number>();
  edl.overlays.forEach((o, i) => {
    if (!counted(o)) return;
    const exact = pool.find(
      (b) => !b.used && overlayContentKey(b.o) === overlayContentKey(o) && place(b.o) === place(o)
    );
    if (exact) exact.used = true;
    else touched.add(i);
  });
  return touched;
}

function checkMusic(edl: VideoAiEdl, ctx: ValidationContext): string[] {
  if (!edl.music) return [];
  const asset = ctx.assets.find((a) => a.id === edl.music?.assetId);
  return asset?.kind === 'audio' ? [] : [`Musik ${edl.music.assetId} gibt es nicht.`];
}

export { normalizeText, numbersIn, quotesIn };
