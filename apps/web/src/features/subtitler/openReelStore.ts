import { create } from 'zustand';

/**
 * The saved reel SubtitlerPage has open. The page drops `?project=` from its
 * address once the reel is loaded, so the address does not tell.
 */
export const useOpenReelStore = create<{ projectId: string | null }>(() => ({ projectId: null }));
