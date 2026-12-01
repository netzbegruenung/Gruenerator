import { create } from 'zustand';

export interface PendingPin {
  pageId: string;
  x: number;
  y: number;
}

interface PdfCommentsState {
  /** Published in awareness as `commentsVersion`; bumped after an own create/resolve. */
  localVersion: number;
  /** A pin placed on the page that still waits for its text (composer lives in the panel). */
  pending: PendingPin | null;
  activeId: string | null;
  /** Counter the page watches to switch the sidebar to the comments tab. */
  openRequest: number;
  bumpVersion: () => void;
  startPin: (pin: PendingPin) => void;
  cancelPin: () => void;
  setActive: (id: string | null) => void;
  reset: () => void;
}

const initial = { localVersion: 0, pending: null, activeId: null, openRequest: 0 };

export const usePdfCommentsStore = create<PdfCommentsState>()((set) => ({
  ...initial,
  bumpVersion: () => set((s) => ({ localVersion: s.localVersion + 1 })),
  startPin: (pending) => set((s) => ({ pending, activeId: null, openRequest: s.openRequest + 1 })),
  cancelPin: () => set({ pending: null }),
  setActive: (activeId) =>
    set((s) => ({
      activeId,
      pending: null,
      openRequest: activeId ? s.openRequest + 1 : s.openRequest,
    })),
  reset: () => set({ ...initial }),
}));
