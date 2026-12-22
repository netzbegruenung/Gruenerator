'use client';

import { useEffect } from 'react';

import { useAgentStore } from '../../stores/chatStore';

/**
 * Der Chat aus der URL ließ sich wegen eines Netz- oder Serverfehlers nicht
 * öffnen (gesetzt von ChatThreadRouting). Gelöscht ist er nicht, also bleibt
 * die URL stehen und hier steht „Erneut versuchen“. Kommt der Browser wieder
 * online oder der Tab in den Vordergrund, versucht es das Routing von selbst.
 */
export function ThreadLoadErrorBanner() {
  const failed = useAgentStore((s) => s.threadRouteError);

  useEffect(() => {
    if (!failed) return undefined;
    const retry = () => useAgentStore.getState().retryThreadRoute();
    const onVisible = () => {
      if (document.visibilityState === 'visible') retry();
    };
    window.addEventListener('online', retry);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('online', retry);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [failed]);

  if (!failed) return null;
  return (
    <div
      role="alert"
      className="mx-auto flex w-full max-w-[720px] flex-wrap items-center justify-center gap-x-3 gap-y-1 px-4 py-2 text-center text-sm text-foreground"
    >
      <span>Chat konnte nicht geladen werden</span>
      <button
        type="button"
        onClick={() => useAgentStore.getState().retryThreadRoute()}
        className="rounded-full border border-primary/30 bg-background px-3 py-1 text-sm text-foreground transition-colors hover:border-primary/50 hover:bg-primary/10"
      >
        Erneut versuchen
      </button>
    </div>
  );
}
