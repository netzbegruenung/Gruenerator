import { create } from 'zustand';

import type { PdfRemoteSelection } from '../usePdfAwareness';

/** Local, unshared UI state of the guided fill mode. */
interface FillState {
  /** Fields the person is typing in: they stay in "Noch ausfüllen" until blur. */
  pendingIds: ReadonlySet<string>;
  /** The field this person focuses (published as awareness `fieldId`). */
  focusedFieldId: string | null;
  /** Others' awareness, for the coloured field label. */
  remotes: PdfRemoteSelection[];
  /** Set by "Auf der Seite zeigen"; the overlay scrolls its box into view. */
  revealRequest: { fieldId: string; nonce: number } | null;
  addPending: (id: string) => void;
  removePending: (id: string) => void;
  setFocused: (id: string | null) => void;
  setRemotes: (remotes: PdfRemoteSelection[]) => void;
  reveal: (fieldId: string) => void;
  reset: () => void;
}

export const useFillStore = create<FillState>()((set) => ({
  pendingIds: new Set(),
  focusedFieldId: null,
  remotes: [],
  revealRequest: null,
  addPending: (id) =>
    set((s) => (s.pendingIds.has(id) ? s : { pendingIds: new Set(s.pendingIds).add(id) })),
  removePending: (id) =>
    set((s) => {
      if (!s.pendingIds.has(id)) return s;
      const next = new Set(s.pendingIds);
      next.delete(id);
      return { pendingIds: next };
    }),
  setFocused: (focusedFieldId) => set({ focusedFieldId }),
  setRemotes: (remotes) => set({ remotes }),
  reveal: (fieldId) =>
    set((s) => ({ revealRequest: { fieldId, nonce: (s.revealRequest?.nonce ?? 0) + 1 } })),
  reset: () =>
    set({ pendingIds: new Set(), focusedFieldId: null, remotes: [], revealRequest: null }),
}));
