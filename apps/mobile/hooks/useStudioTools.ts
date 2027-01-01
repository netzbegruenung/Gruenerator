import { useMemo } from 'react';

import { PARTEITAGE_TOOL, type ToolDef } from '../components/tools/toolsConfig';

import { useAllowedFeatures } from './useEarlyAccess';

/**
 * The creation tools Tools lists (and the drawer can star): only Parteitage,
 * for those who may use it, as on web. Everything else is started from the Workplace.
 */
export function useStudioTools(): ToolDef[] {
  const hasParteitage = useAllowedFeatures().allowed.has('parteitage');
  return useMemo(() => (hasParteitage ? [PARTEITAGE_TOOL] : []), [hasParteitage]);
}
