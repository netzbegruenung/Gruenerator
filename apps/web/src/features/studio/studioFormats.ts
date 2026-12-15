import { STUDIO_FORMATS, type StudioFormat } from '@gruenerator/shared/studio';

import { isAdminOnlyPath } from '../../config/adminToolsGate';
import {
  CANVAS_TOOLS,
  filterWorkplaceTools,
  OFFICE_SUITE_TOOLS,
} from '../../config/workplaceToolsConfig';

/** The strip without the tools this instance does not offer or this person may not see yet. */
export function visibleStudioFormats(canSeeAdminTools: boolean): StudioFormat[] {
  const offered = new Set(
    [...filterWorkplaceTools(CANVAS_TOOLS), ...filterWorkplaceTools(OFFICE_SUITE_TOOLS)].map(
      (tool) => tool.id
    )
  );
  return STUDIO_FORMATS.filter((format) => {
    if (format.id === 'vorlagen') return false;
    if (format.target.kind === 'path' && isAdminOnlyPath(format.target.path) && !canSeeAdminTools)
      return false;
    const toolId = 'toolId' in format.target ? (format.target.toolId ?? null) : null;
    return toolId === null || offered.has(toolId);
  });
}
