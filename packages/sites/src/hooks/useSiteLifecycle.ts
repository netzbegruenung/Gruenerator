import { useRef, useState } from 'react';

import { useSiteMutations } from './useSite';
import { useToast } from './useToast';

/**
 * Unpublish and delete, for the editor's site menu and the overview tile alike. `guarded` runs any
 * action under the same busy state, so the editor's publish and an unpublish cannot overlap.
 */
export function useSiteLifecycle(siteId: string) {
  const toast = useToast();
  const { togglePublish, deleteSite } = useSiteMutations();
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const guarded = async (action: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await action();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const unpublish = () =>
    guarded(async () => {
      try {
        await togglePublish({ id: siteId, publish: false });
        toast.success('Veröffentlichung zurückgezogen');
      } catch {
        toast.error('Zurückziehen fehlgeschlagen');
      }
    });

  const remove = () =>
    guarded(async () => {
      try {
        await deleteSite(siteId);
        toast.success('Website gelöscht', 'Sie liegt 30 Tage im Papierkorb.');
      } catch {
        toast.error('Löschen fehlgeschlagen');
      }
    });

  return { busy, guarded, unpublish, remove };
}
