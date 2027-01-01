'use client';

import { createContext, useContext } from 'react';

/** Opens a copy of the chat up to and including the answer with this row id. */
export type ForkFromMessage = (messageId: string) => Promise<void>;

/**
 * „Ab hier neuer Chat" under an answer. Set by the surface: only a host with a
 * chat page of its own can open the copy, and it leaves it out for chats that
 * are never copied (temporary, friend). Null = the action is not offered.
 */
const ForkFromMessageContext = createContext<ForkFromMessage | null>(null);

export const ForkFromMessageProvider = ForkFromMessageContext.Provider;

export function useForkFromMessage(): ForkFromMessage | null {
  return useContext(ForkFromMessageContext);
}
