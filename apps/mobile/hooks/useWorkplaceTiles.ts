import { useAuthStore } from '@gruenerator/shared/stores';
import { useMemo } from 'react';

import { workplaceTiles, type WorkplaceTool } from '../components/tools/toolsConfig';
import { DEV_AUTH_BYPASS } from '../services/devAuth';

/** The Arbeiten tiles this person sees: Sites only for instance admins. */
export function useWorkplaceTiles(): WorkplaceTool[] {
  const isAdmin = useAuthStore((s) => s.user?.is_admin === true) || DEV_AUTH_BYPASS;
  return useMemo(() => workplaceTiles({ isAdmin }), [isAdmin]);
}
