/** The scenes of a cut as the page shows them: with their sentences, times and what is out. */
import { type VideoAiProjectDto, type VideoAiSentence } from '@gruenerator/contracts';

export interface SceneView {
  id: string;
  name: string;
  /** In the scene's order, the ones cut out included. */
  sentences: VideoAiSentence[];
  /** Output seconds; both 0 while the whole scene is out. */
  start: number;
  end: number;
  duration: number;
  /** Nothing of it is in the cut. */
  out: boolean;
  /** Taken out as a whole, so it can come back as a whole. */
  canReturn: boolean;
}

export const isIn = (sentence: VideoAiSentence) => sentence.outStart !== null;

export function sceneViews(project: VideoAiProjectDto): SceneView[] {
  const sentences = new Map((project.sentences ?? []).map((s) => [s.unitId, s]));
  return (project.edl?.scenes ?? []).map(({ id, name, unitIds, parked }) => {
    const own = unitIds.flatMap((unitId) => sentences.get(unitId) ?? []);
    const live = own.filter(isIn);
    const start = Math.min(...live.map((s) => s.outStart ?? 0));
    const end = Math.max(...live.map((s) => s.outEnd ?? 0));
    const out = live.length === 0;
    return {
      id,
      name,
      sentences: own,
      start: out ? 0 : start,
      end: out ? 0 : end,
      duration: out ? 0 : end - start,
      out,
      canReturn: out && (parked?.length ?? 0) > 0,
    };
  });
}

export const reelSeconds = (scenes: readonly SceneView[]) =>
  Math.max(0, ...scenes.map((s) => s.end));

/** The scene that plays at `time`: the last one that has started. */
export function sceneAt(scenes: readonly SceneView[], time: number): SceneView | null {
  const live = scenes.filter((s) => !s.out);
  return live.filter((s) => s.start <= time + 0.05).at(-1) ?? live[0] ?? null;
}

/** The sentence that plays at `time`. */
export const sentenceAt = (scene: SceneView, time: number): VideoAiSentence | null =>
  scene.sentences.filter((s) => s.outStart !== null && s.outStart <= time + 0.05).at(-1) ?? null;

const WORDS = ['null', 'eine', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun'];
export const countWord = (n: number) => WORDS[n] ?? String(n);

/** How many videos the cut takes speech from. */
export const usedClips = (project: VideoAiProjectDto) =>
  new Set((project.sentences ?? []).filter(isIn).map((s) => s.clipId)).size;

/** Runs of neighbouring sentences from one clip: a run is one place in the cut. */
export function placesOf(project: VideoAiProjectDto, inputId: string): number {
  const edl = project.edl;
  if (!edl) return 0;
  let speech = 0;
  let last: string | null = null;
  for (const { unitId } of edl.segments) {
    const [clip, sentence] = unitId.split('.s');
    if (clip === inputId && last !== `${clip}.s${Number(sentence) - 1}`) speech += 1;
    last = unitId;
  }
  const shown = edl.overlays.filter(
    (o) =>
      (o.kind === 'broll' && o.clipId === inputId) || (o.kind === 'asset' && o.assetId === inputId)
  ).length;
  return speech + shown + (edl.music?.assetId === inputId ? 1 : 0);
}
