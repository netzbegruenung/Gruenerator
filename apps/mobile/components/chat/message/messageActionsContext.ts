import { createContext, useContext } from 'react';

/**
 * Whether an answer shows its action bar (copy, read aloud, regenerate, more). On by default;
 * a guided chat such as the site creator turns it off, its answers are steps, not texts to keep.
 */
const MessageActionsContext = createContext(true);

export const MessageActionsProvider = MessageActionsContext.Provider;

export function useMessageActions(): boolean {
  return useContext(MessageActionsContext);
}
