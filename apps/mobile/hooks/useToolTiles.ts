import { useAuthStore } from '@gruenerator/shared/stores';
import { useMemo } from 'react';

import { toolTiles, type WorkplaceTool } from '../components/tools/toolsConfig';
import { DEV_AUTH_BYPASS } from '../services/devAuth';

/** The Tools tab's tiles this person sees: Terminumfragen and Sites only for instance admins. */
export function useToolTiles(): WorkplaceTool[] {
  const isAdmin = useAuthStore((s) => s.user?.is_admin === true) || DEV_AUTH_BYPASS;
  return useMemo(() => toolTiles({ isAdmin }), [isAdmin]);
}
