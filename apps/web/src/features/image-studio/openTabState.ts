import { type SidebarTabId } from '@gruenerator/canvas-editor';

/**
 * Router state for `/studio/canvas/:id`: whoever navigates there may ask for a
 * sidebar tab to be open on arrival: the Vorlagen tab („Neues Sharepic" in the
 * Studio) or the chat („Im Chat bearbeiten" on a design card). Router state,
 * not a query param, so a reload or a shared link opens the editor as usual.
 */
export const OPEN_VORLAGEN_STATE = { openTab: 'vorlagen' } as const;
export const OPEN_CHAT_STATE = { openTab: 'chat' } as const;

/** The tab the router state asks for, or null for anything else. */
export function openTabFromState(state: unknown): SidebarTabId | null {
  if (typeof state !== 'object' || state === null) return null;
  const { openTab } = state as { openTab?: unknown };
  return openTab === OPEN_VORLAGEN_STATE.openTab || openTab === OPEN_CHAT_STATE.openTab
    ? openTab
    : null;
}
