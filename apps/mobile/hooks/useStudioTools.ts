import { useAuthStore } from '@gruenerator/shared/stores';
import { useMemo } from 'react';

import { PARTEITAGE_TOOL, type ToolDef } from '../components/tools/toolsConfig';
import { DEV_AUTH_BYPASS } from '../services/devAuth';

/**
 * The creation tools Tools lists (and the drawer can star): only Parteitage,
 * for instance admins as on web. Everything else is started from the Workplace.
 */
export function useStudioTools(): ToolDef[] {
  const isAdmin = useAuthStore((s) => s.user?.is_admin === true) || DEV_AUTH_BYPASS;
  return useMemo(() => (isAdmin ? [PARTEITAGE_TOOL] : []), [isAdmin]);
}
