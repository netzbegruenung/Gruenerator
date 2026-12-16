import type { EditorAssistantState } from './types';

/**
 * Pure reducer for the thread-bootstrap gate. Extracted so the loading/error/
 * ready branching is unit-testable without React or react-query.
 */
export function deriveGateState(input: {
  error: unknown;
  isLoading: boolean;
  threadId: string | null | undefined;
}): { status: 'error'; error: Error } | { status: 'loading' } | { status: 'ready' } {
  if (input.error) {
    return {
      status: 'error',
      error: input.error instanceof Error ? input.error : new Error(String(input.error)),
    };
  }
  if (input.isLoading || !input.threadId) {
    return { status: 'loading' };
  }
  return { status: 'ready' };
}

/**
 * Whether the async-loaded thread history should be imported into the runtime.
 * `useLocalRuntime` snapshots `initialMessages` only on first render, so history
 * arriving later must be imported explicitly — but never while a stream is in
 * flight (that would clobber the in-progress assistant message) and only once.
 */
export function shouldImportHistory(input: {
  alreadyImported: boolean;
  messageCount: number;
  isRunning: boolean;
}): boolean {
  if (input.alreadyImported) return false;
  if (input.messageCount === 0) return false;
  if (input.isRunning) return false;
  return true;
}

/**
 * Which resolved thread the editor host is bound to, and how often that binding
 * has switched from one thread to another. The generation keys the host: it
 * must stay put when the first id arrives (null → id; remounting there threw
 * away the editor below the provider, #6662) and bump when a different thread
 * replaces a resolved one, so the runtime starts fresh. A lookup that goes back
 * to loading keeps the last binding.
 */
export interface ThreadBinding {
  threadId: string | null;
  generation: number;
}

export const INITIAL_THREAD_BINDING: ThreadBinding = { threadId: null, generation: 0 };

/** Returns `prev` itself when nothing changes, so callers can compare by identity. */
export function nextThreadBinding(prev: ThreadBinding, threadId: string | null): ThreadBinding {
  if (!threadId || threadId === prev.threadId) return prev;
  return {
    threadId,
    generation: prev.threadId === null ? prev.generation : prev.generation + 1,
  };
}

/** Type guard narrowing the exposed state to its ready branch. */
export function isReady(
  state: EditorAssistantState
): state is Extract<EditorAssistantState, { status: 'ready' }> {
  return state.status === 'ready';
}
