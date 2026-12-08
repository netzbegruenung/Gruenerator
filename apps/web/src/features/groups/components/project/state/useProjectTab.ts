import { type ProjectView } from '@gruenerator/contracts';
import { resolveProjectTab, type ProjectTab } from '@gruenerator/shared/groups';
import { useCallback, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';

import {
  isProjectSettingsSection,
  type ProjectSettingsSection,
} from '../settings/ProjectSettingsDialog';

/**
 * Was in der Adresse steht: der offene Reiter (`?ansicht=`), ein Beitrags-Link
 * (`?beitrag=`) und der offene Einstellungsbereich (`?einstellungen=`).
 * Nur Reiter aus `views` lassen sich öffnen.
 */
export function useProjectTab(views: readonly ProjectView[], startView: string | null | undefined) {
  const [searchParams, setSearchParams] = useSearchParams();
  const view = resolveProjectTab(
    searchParams.get('ansicht'),
    !!searchParams.get('beitrag'),
    startView,
    views
  );
  const canGo = useCallback((tab: ProjectTab) => views.includes(tab), [views]);
  const updateParams = useCallback(
    (change: (next: URLSearchParams) => void) =>
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          change(next);
          return next;
        },
        { replace: true }
      ),
    [setSearchParams]
  );
  const selectTab = useCallback(
    (tab: ProjectTab) =>
      updateParams((next) => {
        next.set('ansicht', tab);
        // Der Beitrags-Link hat seinen Zweck erfüllt, sobald man weiterklickt.
        next.delete('beitrag');
      }),
    [updateParams]
  );
  const goToTab = useCallback(
    (tab: ProjectTab) => {
      selectTab(tab);
      window.scrollTo({ top: 0 });
    },
    [selectTab]
  );

  const settingsParam = searchParams.get('einstellungen');
  const settingsSection: ProjectSettingsSection | null = isProjectSettingsSection(settingsParam)
    ? settingsParam
    : null;
  const openSettings = useCallback(
    (section: ProjectSettingsSection | null) =>
      updateParams((next) => {
        if (section) next.set('einstellungen', section);
        else next.delete('einstellungen');
      }),
    [updateParams]
  );

  // Der frühere Reiter „Widgets“ lebt in den Einstellungen; alte Links führen dorthin.
  const legacyWidgetsTab = searchParams.get('ansicht') === 'widgets';
  useEffect(() => {
    if (!legacyWidgetsTab) return;
    updateParams((next) => {
      next.delete('ansicht');
      next.set('einstellungen', 'widgets');
    });
  }, [legacyWidgetsTab, updateParams]);

  // Der frühere Reiter „Kontext“ ist im Office aufgegangen; alte Links führen dorthin.
  const legacyInhalteTab = searchParams.get('ansicht') === 'inhalte';
  useEffect(() => {
    if (!legacyInhalteTab) return;
    updateParams((next) => next.set('ansicht', 'office'));
  }, [legacyInhalteTab, updateParams]);

  return { view, canGo, selectTab, goToTab, settingsSection, openSettings };
}
