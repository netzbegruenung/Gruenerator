/**
 * Captions of a shared video, read from the subtitler project it was made from
 * (`shared_media.project_id` / `subtitler_shared_videos.project_id`). The share
 * rows keep no transcript of their own; the project's saved segments are the
 * text the video was subtitled with (#6269).
 */
import { type SubtitleSegment } from '@gruenerator/contracts';

import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { createLogger } from '../../utils/logger.js';

const log = createLogger('projectCaptions');

/** `subtitler_projects.subtitles` is `JSON.stringify(SubtitleSegment[])`; older rows hold other text. */
export function parseCaptionSegments(stored: string | null | undefined): SubtitleSegment[] | null {
  if (!stored || !stored.trimStart().startsWith('[')) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(stored);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed)) return null;
  const segments = parsed
    .filter(
      (s): s is SubtitleSegment =>
        typeof s === 'object' &&
        s !== null &&
        typeof (s as SubtitleSegment).text === 'string' &&
        typeof (s as SubtitleSegment).startTime === 'number' &&
        typeof (s as SubtitleSegment).endTime === 'number' &&
        (s as SubtitleSegment).text.trim() !== ''
    )
    .map((s) => ({ startTime: s.startTime, endTime: s.endTime, text: s.text }));
  return segments.length > 0 ? segments : null;
}

/** Null when the share has no project or the project has no usable transcript. */
export async function loadProjectCaptions(
  projectId: string | null | undefined
): Promise<SubtitleSegment[] | null> {
  if (!projectId) return null;
  try {
    const rows = (await getPostgresInstance().query(
      `SELECT subtitles FROM subtitler_projects WHERE id = $1 AND deleted_at IS NULL`,
      [projectId]
    )) as Array<{ subtitles: string | null }>;
    return parseCaptionSegments(rows[0]?.subtitles);
  } catch (error: unknown) {
    // swallow-ok: the page shows its "no transcript" hint instead of failing
    log.warn(
      `Could not load captions for project ${projectId}: ${error instanceof Error ? error.message : String(error)}`
    );
    return null;
  }
}
