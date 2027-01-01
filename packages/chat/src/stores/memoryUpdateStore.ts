import { create } from 'zustand';

/**
 * Answers after which „Von selbst merken" changed the memory, by server message
 * id. The review writes after the stream has ended, so the live message cannot
 * carry it; the host reports it here. After a reload the same line comes from
 * `custom.memoryUpdated`.
 */
interface MemoryUpdateState {
  messageIds: ReadonlySet<string>;
}

export const useMemoryUpdateStore = create<MemoryUpdateState>(() => ({ messageIds: new Set() }));

export function markMemoryUpdated(messageId: string): void {
  useMemoryUpdateStore.setState((s) => ({ messageIds: new Set(s.messageIds).add(messageId) }));
}
