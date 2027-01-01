import { type SiteFormLabel } from '@gruenerator/contracts';
import { create } from 'zustand';

import { SitesApiError } from '../utils/errorHandler';

import { useSiteMutations } from './useSite';
import { useToast } from './useToast';

/** The server's own sentence (limit reached, taken), else nothing: the title says what failed. */
function reason(error: unknown): string | undefined {
  return error instanceof SitesApiError && error.status < 500 ? error.message : undefined;
}

/** The sites an action is running for: shared, as publishing and the settings are two components. */
const useBusySites = create<Record<string, boolean>>()(() => ({}));

/**
 * Unpublish, delete, rename and duplicate, for the editor's settings and the overview tile.
 * `guarded` runs any action under the site's one busy state, so the editor's publish and an
 * unpublish from the settings cannot overlap.
 */
export function useSiteLifecycle(siteId: string, label: SiteFormLabel) {
  const toast = useToast();
  const { togglePublish, deleteSite, renameSite, duplicateSite } = useSiteMutations();
  const busy = useBusySites((s) => s[siteId] === true);

  const guarded = async (action: () => Promise<void>) => {
    if (useBusySites.getState()[siteId]) return;
    useBusySites.setState({ [siteId]: true });
    try {
      await action();
    } finally {
      useBusySites.setState({ [siteId]: false });
    }
  };

  const unpublish = () =>
    guarded(async () => {
      try {
        await togglePublish({ id: siteId, publish: false });
        toast.success(`${label} ist offline`);
      } catch {
        toast.error('Offline nehmen fehlgeschlagen');
      }
    });

  const remove = () =>
    guarded(async () => {
      try {
        await deleteSite(siteId);
        toast.success(`${label} gelöscht`, 'Sie liegt 30 Tage im Papierkorb.');
      } catch {
        toast.error('Löschen fehlgeschlagen');
      }
    });

  const rename = (title: string) =>
    guarded(async () => {
      try {
        await renameSite({ id: siteId, title });
        toast.success(`${label} umbenannt`);
      } catch (error) {
        toast.error('Umbenennen fehlgeschlagen', reason(error));
      }
    });

  const duplicate = () =>
    guarded(async () => {
      try {
        const copy = await duplicateSite(siteId);
        toast.success(`${label} dupliziert`, `Die Kopie heißt „${copy.site_title}“.`);
      } catch (error) {
        toast.error('Duplizieren fehlgeschlagen', reason(error));
      }
    });

  return { busy, guarded, unpublish, remove, rename, duplicate };
}
