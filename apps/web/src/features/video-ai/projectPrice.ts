import {
  type VideoAiProjectDto,
  videoAiHighlightTreeUnits,
  videoAiTreeUnits,
} from '@gruenerator/contracts';

import { treesText } from './material/MaterialScreen';

/**
 * What this project was booked with, or null where its own files do not say: a
 * clip of a long video and the reels of one upload were priced differently.
 */
export function projectPrice(project: VideoAiProjectDto): string | null {
  const seconds = project.inputs.reduce((sum, i) => sum + (i.durationSeconds ?? 0), 0);
  if (seconds <= 0 || project.parentProjectId || (project.themes?.length ?? 0) > 0) return null;
  return treesText(
    project.brief.mode === 'highlights'
      ? videoAiHighlightTreeUnits(seconds)
      : videoAiTreeUnits(seconds)
  );
}
