/**
 * The JSONB shapes of `video_ai_projects`. Internal to the API (the page sees
 * VideoAiProjectDto), but persisted: change additively, and read old rows
 * tolerantly.
 *
 * The unit breaks of a clip are stored, not only re-derived: a saved cut
 * addresses units by id, and a change of the split rules must not re-address
 * the cuts already saved.
 */
import {
  type VideoAiEdl,
  type VideoAiInputRole,
  type VideoAiOp,
  type VideoAiTheme,
} from '@gruenerator/contracts';

import { type FrameCell } from './describeFrames.js';
import { type FaceTrack } from './faces/observeFaces.js';
import { type ClipAnalysis } from './ffmpegAnalysis.js';
import {
  buildTranscriptUnits,
  unitsFromBreaks,
  type TranscriptUnit,
  type TranscriptWord,
} from './transcriptUnits.js';

export interface StoredVideoAiInput {
  /** `c1` for clips, `a1` for everything else, in the order sent. */
  id: string;
  mediaId: string;
  role: VideoAiInputRole;
  title: string;
  /** Length of a video; missing on rows stored before 12/2026. */
  durationSeconds?: number;
}

export interface StoredClipAnalysis {
  clipId: string;
  role: 'footage' | 'broll';
  /** The working copy (H.264, CFR 30, levelled sound) as a Mediathek video. */
  proxyMediaId: string;
  proxyShareToken: string;
  duration: number;
  /** Of the working copy, rotation applied; null if the probe could not tell. */
  width: number | null;
  height: number | null;
  /** Transcript units are rebuilt from these, split at `unitBreaks`. */
  words: TranscriptWord[];
  /** Index of the first word of every unit; missing on rows analysed before 11/2026. */
  unitBreaks?: number[];
  detectors: ClipAnalysis;
  /** Face track of footage clips; missing = analysed before 12/2026, null = no model or failed. */
  faces?: FaceTrack | null;
  cells: FrameCell[];
  /**
   * Same number = same person, across the clips of the project (speakers.ts);
   * null = nobody or several people. Missing = not looked at.
   */
  speaker?: number | null;
}

/** For `findTakeGroups`: clip id → number of the person. */
export const speakersOf = (
  clips: readonly Pick<StoredClipAnalysis, 'clipId' | 'speaker'>[]
): Map<string, number | null> => new Map(clips.map((c) => [c.clipId, c.speaker ?? null]));

/** The clip's units: at the stored breaks, else under the current split rules. */
export function clipUnits(
  clip: Pick<StoredClipAnalysis, 'clipId' | 'words' | 'unitBreaks'>
): TranscriptUnit[] {
  return clip.unitBreaks
    ? unitsFromBreaks(clip.clipId, clip.words, clip.unitBreaks)
    : buildTranscriptUnits(clip.clipId, clip.words);
}

export interface StoredAssetAnalysis {
  id: string;
  kind: 'image' | 'logo' | 'audio';
  description: string | null;
  durationSeconds: number | null;
}

export interface StoredVideoAiAnalysis {
  clips: StoredClipAnalysis[];
  assets: StoredAssetAnalysis[];
  /** Clips left out because they cannot be read; "Nochmal versuchen" looks at them again. */
  skipped?: { clipId: string; reason: string }[];
}

export interface StoredVideoAiTheme extends VideoAiTheme {
  unitIds: string[];
}

export interface StoredVideoAiThemes {
  list: StoredVideoAiTheme[];
  /** The topics of this reel; null = the person has not answered yet. */
  chosen: string[] | null;
  /** Second and further reels of one upload: that project carries the price. */
  paidBy?: string;
}

/** One change of a round: what can be taken back on its own. */
export interface StoredVideoAiChange {
  id: string;
  label: string;
  /** Overlays by id, never by index, so the change can be replayed without its neighbours. */
  ops: VideoAiOp[];
}

export interface StoredVideoAiRound {
  feedback: string;
  reply: string;
  sceneId: string | null;
}

export interface StoredVideoAiVersion {
  version: number;
  edl: VideoAiEdl;
  /** Label in the version list ("Erster Schnitt", "Logo größer"). */
  summary: string;
  /** Unit id → reason, for the "Rausgeschnitten" list. */
  omitted: Record<string, string>;
  rationale: string | null;
  createdAt: string;
  /** Length of the cut; missing on rows stored before 12/2026. */
  seconds?: number;
  /**
   * The version this one was made from. Missing on the first cut and on rows
   * stored before 12/2026: the replay of `history.ts` starts there.
   */
  base?: number;
  changes?: StoredVideoAiChange[];
  /** Ids of earlier changes that are taken back in this version. */
  undone?: string[];
  /** Set when the version came from a correction in words. */
  round?: StoredVideoAiRound;
}

/** Clips get `c1…`, assets `a1…`, counted separately, in the order sent, after `existing`. */
export function assignInputIds<T extends { role: VideoAiInputRole }>(
  inputs: readonly T[],
  existing: readonly { id: string }[] = []
): (T & { id: string })[] {
  const last = (prefix: string) =>
    Math.max(
      0,
      ...existing.filter((i) => i.id.startsWith(prefix)).map((i) => Number(i.id.slice(1)))
    );
  let clips = last('c');
  let assets = last('a');
  return inputs.map((input) => ({
    ...input,
    id: input.role === 'footage' || input.role === 'broll' ? `c${++clips}` : `a${++assets}`,
  }));
}
