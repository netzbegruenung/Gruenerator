import { useAuthStore } from '@gruenerator/shared/stores';
import { useMemo } from 'react';

import { PARTEITAGE_TOOL, STUDIO_TOOLS, type ToolDef } from '../components/tools/toolsConfig';
import { DEV_AUTH_BYPASS } from '../services/devAuth';

/** The Studio tools this person sees: Parteitage only for instance admins, as on web. */
export function useStudioTools(): ToolDef[] {
  const isAdmin = useAuthStore((s) => s.user?.is_admin === true) || DEV_AUTH_BYPASS;
  return useMemo(() => (isAdmin ? [...STUDIO_TOOLS, PARTEITAGE_TOOL] : STUDIO_TOOLS), [isAdmin]);
}
