/**
 * Hints about the material, shown with the first plan: what no cut can fix
 * ("Unschärfe rettet kein Schnitt"). Volume is not among them on purpose —
 * the working copy levels every clip to -14 LUFS by construction.
 */
import { type StoredClipAnalysis, type StoredVideoAiInput } from './projectTypes.js';

/** Fewer words than this in a footage clip means hardly anything is said. */
export const MIN_FOOTAGE_WORDS = 10;
/** …unless the clip is short: two words in three seconds are a greeting. */
export const MIN_WORDS_PER_SECOND = 0.5;
/** Share of a clip that has to be soft or dark before it is worth a word. */
export const QUALITY_SHARE = 0.5;
/** Seconds the working copy may be shorter than the file says before it counts as damaged. */
export const MISSING_SECONDS = 2;

export function materialWarnings(
  clips: readonly StoredClipAnalysis[],
  inputs: readonly Pick<StoredVideoAiInput, 'id' | 'title' | 'durationSeconds'>[]
): string[] {
  const byId = new Map(inputs.map((i) => [i.id, i]));
  const warnings: string[] = [];
  for (const clip of clips) {
    const quiet = Math.min(MIN_FOOTAGE_WORDS, clip.duration * MIN_WORDS_PER_SECOND);
    const input = byId.get(clip.clipId);
    const name = `„${input?.title ?? clip.clipId}“`;
    if ((input?.durationSeconds ?? 0) - clip.duration > MISSING_SECONDS) {
      warnings.push(`${name} ist beschädigt. Nur ein Teil davon ließ sich lesen.`);
    }
    if (clip.role === 'footage' && clip.words.length < quiet) {
      warnings.push(`In ${name} wird kaum gesprochen.`);
    }
    for (const flag of ['unscharf', 'dunkel'] as const) {
      const seconds = clip.detectors.quality
        .filter((r) => r.flag === flag)
        .reduce((sum, r) => sum + (r.end - r.start), 0);
      if (clip.duration > 0 && seconds / clip.duration > QUALITY_SHARE) {
        warnings.push(`${name} ist über weite Strecken ${flag}.`);
      }
    }
  }
  return warnings;
}
