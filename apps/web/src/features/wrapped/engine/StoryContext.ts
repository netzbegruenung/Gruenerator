/**
 * Ported from Bundestag Wrapped (github.com/Movm/Bundestag_Wrapped, AGPL-3.0)
 */
import { createContext } from 'react';

export interface StoryState {
  activeId: string;
  /** Jump from slide `fromId` to the next one; ignored once the reader has left it. */
  next: (fromId: string) => void;
}

export const StoryContext = createContext<StoryState>({ activeId: '', next: () => {} });

/** Whether the surrounding slide is the one on screen; set by `SlideSection`. */
export const SlideActiveContext = createContext(false);
