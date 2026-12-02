import { create } from 'zustand';

import type { PdfRemoteSelection } from './usePdfAwareness';

interface PdfRemoteState {
  remote: PdfRemoteSelection[];
  setRemote: (remote: PdfRemoteSelection[]) => void;
}

/** The other people's selections, mirrored from `usePdfAwareness` for the overlay layers. */
export const usePdfRemoteStore = create<PdfRemoteState>()((set) => ({
  remote: [],
  setRemote: (remote) => set({ remote }),
}));
