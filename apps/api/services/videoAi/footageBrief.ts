/**
 * Renders the analysed footage as the text the model reads: one line per unit
 * with id, time, following pause and quality marks, then the take groups.
 *
 * The format is the one measured in the spike (2026-11-10, section 5); ids are
 * the only handle the model has, so every line starts with one.
 */
import { type QualityRange } from './ffmpegAnalysis.js';
import { type TakeGroup } from './takeGroups.js';
import { type TranscriptUnit } from './transcriptUnits.js';

export interface BriefClip {
  id: string;
  role: 'footage' | 'broll';
  duration: number;
  quality: readonly QualityRange[];
  /** Number of the person in the clip; absent or null = unknown. */
  speaker?: number | null;
}

/** Pauses shorter than this are not worth a mention. */
const MENTION_PAUSE_SECONDS = 0.5;

export function renderFootageBrief(
  clips: readonly BriefClip[],
  units: readonly TranscriptUnit[],
  takes: readonly TakeGroup[]
): string {
  const lines: string[] = [];
  const people = new Set(clips.flatMap((c) => c.speaker ?? []));
  for (const clip of clips.filter((c) => c.role === 'footage')) {
    const person = people.size > 1 && clip.speaker ? `, Person ${clip.speaker}` : '';
    lines.push(`## Clip ${clip.id} (${clip.duration.toFixed(0)} s${person})`);
    for (const unit of units.filter((u) => u.clipId === clip.id)) {
      const marks = qualityMarks(unit, clip.quality);
      const pause =
        unit.pauseAfter !== null && unit.pauseAfter >= MENTION_PAUSE_SECONDS
          ? ` (Pause danach ${unit.pauseAfter.toFixed(1)} s)`
          : '';
      lines.push(
        `${unit.id} [${unit.start.toFixed(1)}–${unit.end.toFixed(1)} s] „${unit.text}“${pause}` +
          (marks.length > 0 ? ` [${marks.join(', ')}]` : '')
      );
    }
    lines.push('');
  }

  if (takes.length > 0) {
    lines.push('## Mögliche Takes (mehrere Anläufe derselben Aussage)');
    for (const t of takes) lines.push(`- ${t.unitIds.join(', ')} → Vorschlag ${t.preferred}`);
  }
  return lines.join('\n').trim();
}

/** A mark when at least half of the unit falls into a flagged range. */
function qualityMarks(unit: TranscriptUnit, ranges: readonly QualityRange[]): string[] {
  const length = Math.max(0.01, unit.end - unit.start);
  const marks = new Set<string>();
  for (const r of ranges) {
    const covered = Math.min(unit.end, r.end) - Math.max(unit.start, r.start);
    if (covered / length >= 0.5) marks.add(r.flag);
  }
  return [...marks];
}

const UNIT_ID = String.raw`(?:(?:Satz|Sätze|Take)\s+)?(?<![\p{L}\d])(?:c\d+\.)?s\d+(?![\p{L}\d])`;
const UNIT_IDS = `${UNIT_ID}(?:\\s*(?:,|und|oder|bis|–|-)\\s*${UNIT_ID})*`;
const IN_PARENTHESES = new RegExp(String.raw`\s*\((?:siehe\s+|vgl\.\s+)?${UNIT_IDS}\)`, 'gu');
const AFTER_WORD = new RegExp(`(?:(durch|für|gegen|von|in|mit|zu|bei|aus)\\s+)?${UNIT_IDS}`, 'gu');
const ACCUSATIVE = new Set(['durch', 'für', 'gegen']);

/**
 * Sentence ids are the model's handle, not the person's: its reasons name them
 * anyway ("durch s9 ersetzt"), so they are replaced before anyone reads them.
 */
export function withoutUnitIds(text: string): string {
  const replaced = text
    .replace(IN_PARENTHESES, '')
    .replace(AFTER_WORD, (_match, word: string | undefined) => {
      if (!word) return 'ein anderer Satz';
      return ACCUSATIVE.has(word) ? `${word} einen anderen Satz` : `${word} einem anderen Satz`;
    });
  return replaced.startsWith('ein anderer') ? `E${replaced.slice(1)}` : replaced;
}
