import {
  type ProjectPageView,
  resolveProjectView,
  type WorkplaceFilter,
} from '@gruenerator/shared/groups';
import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

/** Ältere Links auf den früheren Einstellungsdialog (`?einstellungen=`) und wo das heute steht. */
const OLD_SETTINGS = {
  benachrichtigungen: 'members',
  allgemein: 'edit',
  zusammenarbeit: 'members',
  zugang: 'members',
  gefahr: 'edit',
} as const;
export type LinkedDialog = (typeof OLD_SETTINGS)[keyof typeof OLD_SETTINGS];

export const linkedDialog = (section: string | null): LinkedDialog | null =>
  Object.entries(OLD_SETTINGS).find(([key]) => key === section)?.[1] ?? null;

/**
 * Was in der Adresse steht: die offene Ansicht (`?ansicht=`), der Filter im
 * Workplace (`?art=`) und ein Beitrags-Link (`?beitrag=`). Eine Ansicht zu
 * öffnen ist ein eigener Schritt im Verlauf, „Zurück" führt also zur Übersicht.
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

  return { view, filter, openView, setFilter };
}
