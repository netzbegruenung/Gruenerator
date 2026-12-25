import { useDraft, useDraftActions, useDraftHistory } from '../draft/SiteDraftContext';
import { type SitesNativeEditorBar, type SitesNativeEditorBarOptions } from '../SitesContext';

import { type SiteMenuEntry } from './SiteMenu';

const noBar = (_options: SitesNativeEditorBarOptions): null => null;

/**
 * Reports the site editor to the app's native bar: the site name (renaming it renames the site),
 * undo on the page, the site menu as "…" and publish as the labelled button. Reports nothing
 * outside the app; `bar.enabled` says whether the page hides its own bar.
 */
export function useNativeSiteBar(
  bar: SitesNativeEditorBar | null,
  {
    canEdit,
    onPage,
    entries,
    primary,
  }: {
    canEdit: boolean;
    /** The page is shown (not the blog): undo applies to it. */
    onPage: boolean;
    entries: readonly SiteMenuEntry[];
    primary?: { label: string; disabled: boolean; run: () => void };
  }
): void {
  const title = useDraft((d) => d.site_title.trim()) || 'Website';
  const history = useDraftHistory();
  const { setField } = useDraftActions();
  const useBar = bar?.useBar ?? noBar;
  useBar({
    title: bar?.enabled ? title : null,
    canEdit,
    onRename: (next) => setField('site_title', next),
    ...(onPage && {
      history: {
        canUndo: history.canUndo,
        canRedo: history.canRedo,
        undo: history.undo,
        redo: history.redo,
      },
    }),
    actions: entries.map((entry) => ({
      id: entry.key,
      label: entry.label,
      ...(entry.destructive && { destructive: true }),
      run: () => entry.onSelect(null),
    })),
    ...(primary && { primaryAction: { id: 'publish', ...primary } }),
  });
}
