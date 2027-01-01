/**
 * „Computer bedienen“: the one run the desktop app has open, and the chat it
 * belongs to. The run ends when the person stops it, stops the answer, leaves
 * that chat, or when the app reports it over.
 */
import { COMPUTER_USE_MAX_RUN_MS, COMPUTER_USE_VERSION } from '@gruenerator/contracts';
import { create } from 'zustand';

import { useChatConfigStore } from './chatConfigStore';
import { useAgentStore } from './chatStore';

import type { ClientToolContext } from '../runtime/clientTools';
import type {
  ComputerUseAction,
  ComputerUseRequest,
  ComputerUseResult,
} from '@gruenerator/contracts';

interface ComputerUseState {
  runId: string | null;
  /** `null` while the run belongs to a chat that has no server thread yet. */
  threadId: string | null;
  starting: boolean;
  /** Rejects with the app's own message, e.g. how to enable access in Chrome. */
  start: () => Promise<void>;
  stop: () => void;
  /** The draft the run was started in just became this thread. */
  bindDraft: (threadId: string) => void;
  /** The `computerUse` block for a request from this chat. */
  requestFor: (threadId: string | null | undefined) => ComputerUseRequest | undefined;
  execute: (args: Record<string, unknown>, ctx?: ClientToolContext) => Promise<ComputerUseResult>;
}

const OFF = { runId: null, threadId: null };

export const useComputerUseStore = create<ComputerUseState>((set, get) => ({
  ...OFF,
  starting: false,

  start: async () => {
    const bridge = useChatConfigStore.getState().computerUse;
    if (!bridge || get().starting) return;
    const threadId = useAgentStore.getState().currentThreadId;
    set({ starting: true });
    try {
      const runId = await bridge.start();
      // Chrome asks the person first; meanwhile they may have opened another chat.
      if (useAgentStore.getState().currentThreadId !== threadId) {
        void bridge.stop(runId);
        return;
      }
      set({ runId, threadId });
      setTimeout(() => {
        if (get().runId === runId) get().stop();
      }, COMPUTER_USE_MAX_RUN_MS);
    } finally {
      set({ starting: false });
    }
  },

  stop: () => {
    const { runId } = get();
    if (!runId) return;
    set(OFF);
    void useChatConfigStore.getState().computerUse?.stop(runId);
  },

  bindDraft: (threadId) => {
    if (get().runId && get().threadId === null) set({ threadId });
  },

  requestFor: (threadId) => {
    const { runId, threadId: owner } = get();
    if (!runId || owner !== (threadId ?? null)) return undefined;
    return { version: COMPUTER_USE_VERSION, runId };
  },

  execute: async (args, ctx) => {
    const { runId, threadId } = get();
    const bridge = useChatConfigStore.getState().computerUse;
    if (
      !bridge ||
      !runId ||
      args.runId !== runId ||
      !ctx?.toolCallId ||
      ctx.threadId !== threadId
    ) {
      return { status: 'cancelled', note: 'Der Zugriff auf Chrome ist beendet.' };
    }
    const stop = () => get().stop();
    ctx.signal?.addEventListener('abort', stop, { once: true });
    try {
      // The server validated the action; the app checks it again before acting.
      const result = await bridge.execute(runId, ctx.toolCallId, args.action as ComputerUseAction);
      if (result.status === 'cancelled') stop();
      return result;
    } finally {
      ctx.signal?.removeEventListener('abort', stop);
    }
  },
}));

useAgentStore.subscribe((state, previous) => {
  if (state.currentThreadId === previous.currentThreadId) return;
  const { runId, threadId, stop } = useComputerUseStore.getState();
  if (runId && state.currentThreadId !== threadId) stop();
});
