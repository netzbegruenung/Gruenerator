import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { useDraft } from '../draft/SiteDraftContext';
import { useDraftFormat } from '../draft/useDraftFormat';

interface EditorPrefs {
  /** Switched on in Einstellungen: the site name's menu offers pages and subpages. */
  multiPage: boolean;
  setMultiPage: (multiPage: boolean) => void;
  /** Switched on in Einstellungen: the layers (order of the blocks) over the preview. */
  layers: boolean;
  setLayers: (layers: boolean) => void;
  /** Switched on in Einstellungen: the way to the blog. See `useBlogEnabled`. */
  blog: boolean;
  setBlog: (blog: boolean) => void;
}

/**
 * How one person likes to work in the editor, kept in this browser. A website is a one-pager
 * unless someone asks for more, so everything here starts off.
 */
export const useEditorPrefs = create<EditorPrefs>()(
  persist(
    (set) => ({
      multiPage: false,
      setMultiPage: (multiPage) => set({ multiPage }),
      layers: false,
      setLayers: (layers) => set({ layers }),
      blog: false,
      setBlog: (blog) => set({ blog }),
    }),
    {
      name: 'gr.sites.editorPrefs',
      // `blog` came later without a new version: a stored state without it keeps the default.
      version: 1,
      migrate: (persisted) => persisted as EditorPrefs,
      partialize: (state) => ({
        multiPage: state.multiPage,
        layers: state.layers,
        blog: state.blog,
      }),
    }
  )
);

/**
 * Whether the editor offers pages: switched on, or the site already has subpages (then it
 * stays on, `locked`, or they could no longer be reached). A link page or business card is one
 * page only.
 */
export function useMultiPage(): { enabled: boolean; locked: boolean } {
  const hasSubpages = useDraft((d) => d.pages.length > 1);
  const switchedOn = useEditorPrefs((s) => s.multiPage);
  const isForm = useDraftFormat() !== null;
  if (isForm) return { enabled: false, locked: false };
  return { enabled: switchedOn || hasSubpages, locked: hasSubpages };
}
