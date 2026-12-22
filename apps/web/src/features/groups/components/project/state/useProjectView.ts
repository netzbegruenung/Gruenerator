import {
  type ProjectPageView,
  resolveProjectView,
  type WorkplaceFilter,
} from '@gruenerator/shared/groups';
import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

import {
  isProjectSettingsSection,
  type ProjectSettingsSection,
} from '../settings/ProjectSettingsDialog';

/**
 * Was in der Adresse steht: die offene Ansicht (`?ansicht=`), der Filter im
 * Workplace (`?art=`), ein Beitrags-Link (`?beitrag=`) und der offene
 * Einstellungsbereich (`?einstellungen=`). Eine Ansicht zu öffnen ist ein
 * eigener Schritt im Verlauf, „Zurück" führt also zur Übersicht.
 */
export function useProjectView(available: { austausch: boolean; aufgaben: boolean }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const { view, filter } = resolveProjectView(
    {
      ansicht: searchParams.get('ansicht'),
      art: searchParams.get('art'),
      beitrag: searchParams.get('beitrag'),
    },
    available
  );
  const update = useCallback(
    (change: (next: URLSearchParams) => void, replace: boolean) =>
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          change(next);
          return next;
        },
        { replace }
      ),
    [setSearchParams]
  );
  const openView = useCallback(
    (to: ProjectPageView, shareId: string | null = null) => {
      update((next) => {
        for (const key of ['art', 'beitrag', 'card']) next.delete(key);
        if (to === 'uebersicht') next.delete('ansicht');
        else next.set('ansicht', to);
        if (shareId) next.set('beitrag', shareId);
      }, false);
      window.scrollTo({ top: 0 });
    },
    [update]
  );
  const setFilter = useCallback(
    (art: WorkplaceFilter) =>
      update((next) => {
        next.set('ansicht', 'workplace');
        if (art === 'alle') next.delete('art');
        else next.set('art', art);
      }, true),
    [update]
  );

  const settingsParam = searchParams.get('einstellungen');
  const settingsSection: ProjectSettingsSection | null = isProjectSettingsSection(settingsParam)
    ? settingsParam
    : null;
  const openSettings = useCallback(
    (section: ProjectSettingsSection | null) =>
      update((next) => {
        if (section) next.set('einstellungen', section);
        else next.delete('einstellungen');
      }, true),
    [update]
  );

  return { view, filter, openView, setFilter, settingsSection, openSettings };
}
