import { type SidebarTabId } from '@gruenerator/canvas-editor';

/**
 * Router state for `/studio/canvas/:id`: whoever just created the canvas may
 * ask for a sidebar tab to be open on arrival. Only the Vorlagen tab so far
 * („Neues Sharepic" in the Studio). Router state, not a query param, so a
 * reload or a shared link opens the editor as usual.
 */
export const OPEN_VORLAGEN_STATE = { openTab: 'vorlagen' } as const;

/** The tab the router state asks for, or null for anything else. */
export function openTabFromState(state: unknown): SidebarTabId | null {
  if (typeof state !== 'object' || state === null) return null;
  return (state as { openTab?: unknown }).openTab === OPEN_VORLAGEN_STATE.openTab
    ? OPEN_VORLAGEN_STATE.openTab
    : null;
}
