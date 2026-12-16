import { useRef, useState } from 'react';

import { SitesApiError } from '../utils/errorHandler';

import { useSiteMutations } from './useSite';
import { useToast } from './useToast';

/** The server's own sentence (limit reached, taken), else nothing: the title says what failed. */
function reason(error: unknown): string | undefined {
  return error instanceof SitesApiError && error.status < 500 ? error.message : undefined;
}

/**
 * Unpublish, delete, rename and duplicate, for the editor's site menu and the overview tile. `guarded` runs any
 * action under the same busy state, so the editor's publish and an unpublish cannot overlap.
 */
export function useSiteLifecycle(siteId: string) {
  const toast = useToast();
  const { togglePublish, deleteSite, renameSite, duplicateSite } = useSiteMutations();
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

  const rename = (title: string) =>
    guarded(async () => {
      try {
        await renameSite({ id: siteId, title });
        toast.success('Website umbenannt');
      } catch (error) {
        toast.error('Umbenennen fehlgeschlagen', reason(error));
      }
    });

  const duplicate = () =>
    guarded(async () => {
      try {
        const copy = await duplicateSite(siteId);
        toast.success('Website dupliziert', `Die Kopie heißt „${copy.site_title}“.`);
      } catch (error) {
        toast.error('Duplizieren fehlgeschlagen', reason(error));
      }
    });

  return { busy, guarded, unpublish, remove, rename, duplicate };
}
