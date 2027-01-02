import { create } from 'zustand';

/**
 * The search of the Termine tab. In a store, because its bar belongs to the tab bar
 * (`TermineSearchBar`, drawn twice by iOS) and the results to the page.
 */
export const useTermineSearchStore = create<{ query: string; isTyping: boolean }>()(() => ({
  query: '',
  isTyping: false,
}));
