import { useMediaQuery } from '@gruenerator/shared/hooks';

import { useAuthStore } from '@/stores/authStore';

/** Das Betriebssystem oder „Animationen reduzieren“ in den Einstellungen. */
export function useReducedMotion(): boolean {
  const system = useMediaQuery('(prefers-reduced-motion: reduce)');
  const chosen = useAuthStore((s) => s.user?.reduce_motion ?? false);
  return system || chosen;
}
