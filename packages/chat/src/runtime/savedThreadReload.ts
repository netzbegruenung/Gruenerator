// Reload channel for one thread's messages: the server added rows outside a
// turn of this client (a recurring task continued the chat). A private thread
// has no collaboration room, and its history loads once per runtime, so an open
// tab would keep showing — and sending — the conversation without them. Own
// module for the same reason as threadListReload.ts.
const reloadListeners = new Set<(threadId: string) => void>();

export function subscribeSavedThreadReload(cb: (threadId: string) => void): () => void {
  reloadListeners.add(cb);
  return () => reloadListeners.delete(cb);
}

export function requestSavedThreadReload(threadId: string): void {
  reloadListeners.forEach((l) => l(threadId));
}
