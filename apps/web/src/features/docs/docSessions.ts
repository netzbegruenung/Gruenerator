import { create } from 'zustand';

import { contentTabId, useDesktopTabsStore } from '../../stores/desktopTabsStore';

import type { CollaborationUser, SyncGate, useCollaboration } from '@gruenerator/collab';

/**
 * The desktop app keeps the collaboration sessions of the last documents alive across tab
 * switches: `DocSessionHost` runs them outside the page, the page only shows and hides one
 * (`useDocSession`). This store decides which sessions exist. It is part of the app's start,
 * so it imports nothing of the collaboration code but types.
 */
const KEPT_DOCUMENTS = 3;

export type Collaboration = ReturnType<typeof useCollaboration>;

export interface LiveDocSession extends Collaboration {
  /** Kept with the session: once the editor was safe to mount, it is on the next visit too. */
  syncGate: SyncGate;
  /** The server refused the document for good; retrying gains nothing. */
  accessLost: boolean;
  /** The last lookup of the document said: missing, or not shared with this person. */
  documentGone: boolean;
  /** How this person appears to the others while the document is on screen. */
  presence: CollaborationUser;
}

export interface DocSession {
  /** New for every start, so a session that ended never lends its state to the next one. */
  sessionId: number;
  documentId: string;
  userId: string;
  visible: boolean;
  /** null until the host has started it. */
  live: LiveDocSession | null;
}

interface DocSessionsState {
  /** Last shown first. */
  sessions: DocSession[];
  /** Puts a document on screen; true when its session was still running. */
  show: (documentId: string, userId: string) => boolean;
  hide: (documentId: string) => void;
  publish: (sessionId: number, live: LiveDocSession | null) => void;
  /** Ends every hidden session that has no reason to stay. */
  prune: () => void;
  /** Ends the sessions of everyone else, all of them for null (signed out). */
  endOtherUsers: (userId: string | null) => void;
}

let lastSessionId = 0;

/** A hidden document's person is not present in it; a cleared state also ignores late writes. */
function applyPresence({ visible, live }: DocSession): void {
  const awareness = live?.provider?.awareness;
  if (!live || !awareness) return;
  const state = awareness.getLocalState();
  if (!visible) {
    if (state !== null) awareness.setLocalState(null);
  } else if (state === null) {
    // `setLocalStateField` does nothing on a cleared state.
    awareness.setLocalState({ user: live.presence });
  } else if ((state['user'] as CollaborationUser | undefined)?.color !== live.presence.color) {
    // One colour for the whole session. Not compared by id: BlockNote drops it from the state.
    awareness.setLocalStateField('user', live.presence);
  }
}

function withoutEnded(sessions: DocSession[]): DocSession[] {
  const { tabs } = useDesktopTabsStore.getState();
  let recent = 0;
  return sessions.filter(({ visible, documentId, live }) => {
    if (visible) {
      recent += 1;
      return true;
    }
    if (live?.accessLost) return false;
    // Whatever the reason to end it: first the server gets the changes. Offline that means
    // waiting for the connection. A read-only connection would refuse them anyway.
    if (live?.provider?.hasUnsyncedChanges && !live.isReadOnly) return true;
    // A refusal stays in the session's state even after a successful retry: start afresh.
    if (live?.authError || live?.documentGone) return false;
    const tabId = contentTabId(`/office/${documentId}`);
    if (recent >= KEPT_DOCUMENTS || !tabs.some((tab) => tab.id === tabId)) return false;
    recent += 1;
    return true;
  });
}

export const useDocSessionsStore = create<DocSessionsState>()((set, get) => ({
  sessions: [],

  show: (documentId, userId) => {
    const { sessions } = get();
    const known = sessions.find((s) => s.documentId === documentId && s.userId === userId);
    const shown: DocSession = known
      ? { ...known, visible: true }
      : { sessionId: ++lastSessionId, documentId, userId, visible: true, live: null };
    // Before the page renders with it: the editor reads its own user from the awareness state.
    applyPresence(shown);
    set({ sessions: [shown, ...sessions.filter((s) => s !== known)] });
    return shown.live !== null;
  },

  hide: (documentId) => {
    const sessions = get().sessions.map((session) => {
      if (session.documentId !== documentId || !session.visible) return session;
      const hidden = { ...session, visible: false };
      applyPresence(hidden);
      return hidden;
    });
    set({ sessions: withoutEnded(sessions) });
  },

  publish: (sessionId, live) => {
    const sessions = get().sessions.map((session) => {
      if (session.sessionId !== sessionId) return session;
      const next = { ...session, live };
      applyPresence(next);
      return next;
    });
    set({ sessions: withoutEnded(sessions) });
  },

  prune: () => {
    const { sessions } = get();
    const remaining = withoutEnded(sessions);
    if (remaining.length !== sessions.length) set({ sessions: remaining });
  },

  endOtherUsers: (userId) =>
    set((state) => ({ sessions: state.sessions.filter((s) => s.userId === userId) })),
}));
