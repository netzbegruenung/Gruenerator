import { SCHEDULE_POLL_COPY } from '@gruenerator/contracts';
import { create } from 'zustand';

/** The tabs with a search, by route name, and what their field says. */
export const TAB_SEARCH = {
  projekte: 'Projekte durchsuchen',
  studio: 'Workplace durchsuchen',
  termine: `Aufnahmen und ${SCHEDULE_POLL_COPY.plural} durchsuchen`,
} as const;
export type SearchTab = keyof typeof TAB_SEARCH;

/**
 * The searches of the tabs. In a store, because their bar belongs to the tab bar
 * (`TabSearchBar`, drawn twice by iOS) and the results to the page.
 */
export const useTabSearchStore = create<{
  queries: Partial<Record<SearchTab, string>>;
  /** The tab whose field is open. */
  typing: SearchTab | null;
}>()(() => ({ queries: {}, typing: null }));

export const useTabQuery = (tab: SearchTab) => useTabSearchStore((s) => s.queries[tab] ?? '');

export const setTabQuery = (tab: SearchTab, query: string) =>
  useTabSearchStore.setState((s) => ({ queries: { ...s.queries, [tab]: query } }));
