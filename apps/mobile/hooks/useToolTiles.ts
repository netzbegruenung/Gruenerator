import { useMemo } from 'react';

import { toolTiles, type WorkplaceTool } from '../components/tools/toolsConfig';

import { useAllowedFeatures } from './useEarlyAccess';

/** The Tools tab's tiles this person sees. */
export function useToolTiles(): WorkplaceTool[] {
  const { allowed } = useAllowedFeatures();
  return useMemo(() => toolTiles(allowed), [allowed]);
}
