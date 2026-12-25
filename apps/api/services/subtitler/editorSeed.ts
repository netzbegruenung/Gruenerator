/**
 * Hand-off of a subtitler project to the video editor („Bearbeiten“).
 *
 * The editor opens `?untertitel=<projectId>`, calls POST
 * /api/subtitler/projects/:id/editor-seed once its project is empty, and builds
 * a video clip plus a caption track from the answer. It splits the words into
 * captions itself, with the function its own caption button uses, so a handed
 * over project looks exactly like one captioned in the editor.
 */
import path from 'path';

import {
  type SubtitleSegment,
  type SubtitleWord,
  type HeightPreference,
  type SubtitlerEditorCaptionTemplate,
  type SubtitlerEditorSeed,
  type VideoAspectRatio,
} from '@gruenerator/contracts';

import { type SharedMediaRow } from '../../types/media.js';
import { getSharedMediaService } from '../sharedMediaService.js';

import { type SubtitlerProjectService } from './ProjectService.js';

type EditorLocale = 'de-DE' | 'de-AT';

/** Subtitler look → the editor template that looks like its burned-in version. */
const TEMPLATE_FOR_STYLE: Record<EditorLocale, Record<string, SubtitlerEditorCaptionTemplate>> = {
  'de-DE': {
    shadow: 'schlagschatten',
    clean: 'weiss',
    tanne: 'balken-tanne',
    standard: 'balken-schwarz',
  },
  'de-AT': {
    shadow: 'at-schlagschatten',
    clean: 'at-weiss',
    tanne: 'at-balken-gruen',
    standard: 'at-balken-schwarz',
  },
};

export function captionTemplateFor(
  stylePreference: string | null,
  locale: EditorLocale = 'de-DE'
): SubtitlerEditorCaptionTemplate {
  return (
    TEMPLATE_FOR_STYLE[locale][stylePreference ?? ''] ??
    (locale === 'de-AT' ? 'at-schlagschatten' : 'schlagschatten')
  );
}

export function heightPreferenceFor(value: string | null | undefined): HeightPreference {
  return value === 'standard' ? 'standard' : 'tief';
}

const RATIOS: [VideoAspectRatio, number][] = [
  ['9:16', 9 / 16],
  ['4:5', 4 / 5],
  ['1:1', 1],
  ['16:9', 16 / 9],
];

/** Displayed size; `probeVideoMetadata` already swapped width and height for rotated video. */
export function displaySize(
  meta: Record<string, unknown>
): { width: number; height: number } | null {
  const width = typeof meta.width === 'number' ? meta.width : null;
  const height = typeof meta.height === 'number' ? meta.height : null;
  return width && height ? { width, height } : null;
}

/** Where each joined part starts, from `video_metadata.parts`; `[0]` for one video. */
export function clipStartsFor(meta: Record<string, unknown>): number[] {
  const parts = Array.isArray(meta.parts)
    ? meta.parts.filter((d): d is number => typeof d === 'number' && d > 0)
    : [];
  const starts = [0];
  for (const d of parts.slice(0, -1)) starts.push(starts[starts.length - 1] + d);
  return starts;
}

/** The editor canvas closest to the video's shape; 9:16 when the size is unknown. */
export function aspectRatioFor(size: { width: number; height: number } | null): VideoAspectRatio {
  if (!size) return '9:16';
  const ratio = size.width / size.height;
  let best = RATIOS[0];
  for (const candidate of RATIOS) {
    if (Math.abs(Math.log(candidate[1] / ratio)) < Math.abs(Math.log(best[1] / ratio))) {
      best = candidate;
    }
  }
  return best[0];
}

const normalize = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '')
    .trim();

/**
 * The words the editor should caption. The stored provider words, as long as
 * they still say what the segments say; once someone edited the text in the
 * subtitler (or the project predates stored words), each segment's words are
 * spread evenly over its span, like the editor's own SRT import does.
 */
export function wordsForEditor(
  stored: SubtitleWord[] | null,
  segments: SubtitleSegment[]
): SubtitleWord[] {
  if (stored && stored.length > 0) {
    const fromWords = normalize(stored.map((w) => w.word).join(''));
    const fromSegments = normalize(segments.map((s) => s.text).join(''));
    if (fromWords === fromSegments) return stored;
  }
  const words: SubtitleWord[] = [];
  for (const segment of segments) {
    const parts = segment.text.split(/\s+/).filter(Boolean);
    if (parts.length === 0) continue;
    const step = (segment.endTime - segment.startTime) / parts.length;
    parts.forEach((word, i) => {
      words.push({
        word,
        start: segment.startTime + i * step,
        end: segment.startTime + (i + 1) * step,
      });
    });
  }
  return words;
}

function parseSegments(stored: string): SubtitleSegment[] {
  if (!stored.trimStart().startsWith('[')) return [];
  const parsed: unknown = JSON.parse(stored);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(
    (s): s is SubtitleSegment =>
      typeof s === 'object' &&
      s !== null &&
      typeof (s as SubtitleSegment).text === 'string' &&
      typeof (s as SubtitleSegment).startTime === 'number' &&
      typeof (s as SubtitleSegment).endTime === 'number'
  );
}

export type EditorSeedResult =
  { status: 'ok'; seed: SubtitlerEditorSeed } | { status: 'not_found' } | { status: 'source_gone' };

/**
 * Find-then-create is not atomic: two seed calls at once (StrictMode, a retry,
 * two tabs) would copy the video twice. Calls for the same project share one
 * promise. Per process only; across cluster workers the window stays open.
 */
const pendingShares = new Map<string, Promise<string>>();

function projectShareToken(
  userId: string,
  projectId: string,
  videoPath: string,
  title: string,
  duration: number
): Promise<string> {
  const pending = pendingShares.get(projectId);
  if (pending) return pending;
  const shares = getSharedMediaService();
  const created = (async () =>
    (await shares.findProjectVideoShare(userId, projectId, path.basename(videoPath))) ??
    (await shares.createVideoShare(userId, { videoPath, title, duration, projectId }))
      .shareToken)();
  pendingShares.set(projectId, created);
  void created.finally(() => pendingShares.delete(projectId)).catch(() => null);
  return created;
}

export async function buildEditorSeed(
  service: SubtitlerProjectService,
  userId: string,
  projectId: string,
  locale: EditorLocale = 'de-DE'
): Promise<EditorSeedResult> {
  const project = await service.getProjectById(projectId);
  if (!project || project.user_id !== userId) return { status: 'not_found' };

  const source = await service.getVideoSource(userId, projectId);
  if (!source) return { status: 'not_found' };
  if (!source.path) return { status: 'source_gone' };

  const meta = project.video_metadata ?? {};
  const size = displaySize(meta);
  const duration = Number(meta.duration ?? 0) || 0;
  const title = project.title || 'Untertiteltes Video';

  // One Mediathek copy of the original per project: the editor project keeps
  // playing it after the subtitler project is trashed (the 20-project cap).
  const shareToken = await projectShareToken(userId, projectId, source.path, title, duration);

  return {
    status: 'ok',
    seed: {
      title,
      video: {
        shareToken,
        duration,
        width: size?.width ?? null,
        height: size?.height ?? null,
        clipStarts: clipStartsFor(meta),
      },
      aspectRatio: aspectRatioFor(size),
      captionTemplate: captionTemplateFor(project.style_preference, locale),
      heightPreference: heightPreferenceFor(project.height_preference),
      words: wordsForEditor(project.words ?? null, parseSegments(project.subtitles ?? '')),
    },
  };
}

/**
 * A Mediathek video for the editor („Im Video-Editor öffnen“ on its card), in
 * the same shape as a Reel's seed so the editor builds it with the same code:
 * one clip, no captions. Size and duration come from the poster job; without
 * them the editor still plays the clip on a 9:16 canvas.
 */
export function buildMediaEditorSeed(
  item: Pick<
    SharedMediaRow,
    'share_token' | 'title' | 'original_filename' | 'duration' | 'image_metadata'
  >,
  locale: EditorLocale = 'de-DE'
): SubtitlerEditorSeed {
  const size = displaySize(item.image_metadata ?? {});
  return {
    title: item.title || item.original_filename || 'Video',
    video: {
      shareToken: item.share_token,
      duration: Number(item.duration ?? 0) || 0,
      width: size?.width ?? null,
      height: size?.height ?? null,
      clipStarts: [0],
    },
    aspectRatio: aspectRatioFor(size),
    captionTemplate: captionTemplateFor(null, locale),
    heightPreference: heightPreferenceFor(null),
    words: [],
  };
}
