import { act, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAuthStore } from '../../stores/authStore';
import { contentTabId, useDesktopTabsStore } from '../../stores/desktopTabsStore';
import { renderWithProviders } from '../../test-utils';

import DocSessionHost from './DocSessionHost';
import { useDocSessionsStore } from './docSessions';
import { useDocSession } from './useDocSession';

import type * as Platform from '../../utils/platform';
import type { Doc } from 'yjs';

// The real collaboration hook against a fake server connection: what is tested is how long
// a connection and its Y.Doc live, and what the others see of the person meanwhile.

type AwarenessState = Record<string, unknown> | null;

interface FakeProvider {
  name: string;
  document: Doc;
  destroyed: boolean;
  hasUnsyncedChanges: boolean;
  awareness: { getLocalState: () => AwarenessState };
  emit: (event: string, data?: unknown) => void;
}

const { providers, platform } = vi.hoisted(() => ({
  providers: [] as unknown[],
  platform: { desktop: true },
}));

vi.mock('@hocuspocus/provider', () => ({
  HocuspocusProvider: class {
    name: string;
    document: unknown;
    destroyed = false;
    hasUnsyncedChanges = false;
    private state: AwarenessState = {};
    // Same rule as y-protocols: a field cannot be set on a cleared state.
    awareness = {
      getLocalState: () => this.state,
      setLocalState: (state: AwarenessState) => {
        this.state = state;
      },
      setLocalStateField: (field: string, value: unknown) => {
        if (this.state !== null) this.state = { ...this.state, [field]: value };
      },
    };
    private handlers = new Map<string, Set<(data: unknown) => void>>();
    constructor(options: { name: string; document: unknown }) {
      this.name = options.name;
      this.document = options.document;
      providers.push(this);
    }
    on(event: string, handler: (data: unknown) => void) {
      this.handlers.set(event, (this.handlers.get(event) ?? new Set()).add(handler));
    }
    off(event: string, handler: (data: unknown) => void) {
      this.handlers.get(event)?.delete(handler);
    }
    emit(event: string, data?: unknown) {
      this.handlers.get(event)?.forEach((handler) => handler(data));
    }
    connect() {}
    disconnect() {}
    destroy() {
      this.destroyed = true;
    }
  },
}));
vi.mock('y-indexeddb', () => ({
  IndexeddbPersistence: class {
    synced = false;
    whenSynced = new Promise(() => {});
    _db = new Promise(() => {});
    on() {}
    destroy() {}
  },
}));
vi.mock('../../hooks/useCollaborationConfig', () => {
  const config = { url: 'ws://test', getToken: () => Promise.resolve('tok') };
  return { useCollaborationConfig: () => config };
});
vi.mock('../../utils/platform', async (importOriginal) => ({
  ...(await importOriginal<typeof Platform>()),
  isDesktopApp: () => platform.desktop,
}));

const config = { url: 'ws://test', getToken: () => Promise.resolve('tok') };
const user = { id: 'u1', display_name: 'Ada' };

let session: ReturnType<typeof useDocSession>;

function Page({ documentId }: { documentId: string }) {
  session = useDocSession({ documentId, user, config });
  return null;
}

/** The app: the host always, the page only while a document is on screen. */
function App({ shown }: { shown: string | null }) {
  return (
    <>
      <DocSessionHost />
      {shown && <Page documentId={shown} />}
    </>
  );
}

const connectionsTo = (documentId: string) =>
  (providers as FakeProvider[]).filter((provider) => provider.name === documentId);
const latest = (documentId: string) => connectionsTo(documentId).at(-1)!;
const tabOf = (documentId: string) => contentTabId(`/office/${documentId}`)!;
const signIn = (id: string | null) =>
  useAuthStore.setState({ user: id ? ({ id, display_name: 'Ada' } as never) : null });

function renderApp() {
  const { rerender } = renderWithProviders(<App shown={null} />);
  const show = (documentId: string | null) => {
    act(() => {
      if (documentId) useDesktopTabsStore.getState().visit(`/office/${documentId}`, '', false);
    });
    rerender(<App shown={documentId} />);
  };
  const open = async (documentId: string) => {
    show(documentId);
    await waitFor(() => expect(session.provider).toBe(latest(documentId)));
    act(() => latest(documentId).emit('synced', { state: true }));
    expect(session.syncGate).toBe('ready');
  };
  return { show, open };
}

beforeEach(() => {
  providers.length = 0;
  platform.desktop = true;
  useDocSessionsStore.setState({ sessions: [] });
  useDesktopTabsStore.getState().reset();
  signIn('u1');
});
afterEach(() => {
  signIn(null);
  vi.restoreAllMocks();
});

describe('Dokument-Sitzungen der Desktop-App', () => {
  it('nutzt bei der Rückkehr dieselbe Verbindung und öffnet den Editor sofort', async () => {
    const { show, open } = renderApp();
    await open('a');
    const { ydoc, provider } = session;
    await open('b');
    expect(latest('a').destroyed).toBe(false);

    show('a');
    // Without waiting for anything.
    expect(session.provider).toBe(provider);
    expect(session.ydoc).toBe(ydoc);
    expect(session.syncGate).toBe('ready');
    expect(connectionsTo('a')).toHaveLength(1);
  });

  it('zeigt die Person nur in dem Dokument, das sie vor sich hat', async () => {
    const { show, open } = renderApp();
    await open('a');
    expect(latest('a').awareness.getLocalState()?.['user']).toMatchObject({
      id: 'u1',
      name: 'Ada',
    });
    const before = latest('a').awareness.getLocalState()?.['user'];

    await open('b');
    expect(latest('a').awareness.getLocalState()).toBeNull();

    show('a');
    expect(latest('a').awareness.getLocalState()?.['user']).toEqual(before);
    expect(latest('b').awareness.getLocalState()).toBeNull();
  });

  it('meldet niemanden an, wenn die Verbindung erst nach dem Verlassen steht', async () => {
    const { show } = renderApp();
    show('a');
    show(null);
    await waitFor(() => expect(connectionsTo('a')).toHaveLength(1));
    await waitFor(() => expect(latest('a').awareness.getLocalState()).toBeNull());
  });

  it('hält drei Dokumente und beendet das am längsten nicht gezeigte', async () => {
    const { open } = renderApp();
    await open('a');
    await open('b');
    await open('c');
    expect(latest('a').destroyed).toBe(false);
    await open('d');
    expect(latest('a').destroyed).toBe(true);
    expect(['b', 'c', 'd'].some((id) => latest(id).destroyed)).toBe(false);
  });

  it('beendet ein verdrängtes Dokument erst, wenn seine Änderungen angekommen sind', async () => {
    const { open } = renderApp();
    await open('a');
    latest('a').hasUnsyncedChanges = true;
    await open('b');
    await open('c');
    await open('d');
    await open('e');
    expect(latest('a').destroyed).toBe(false);
    // The waiting one takes no place from the others.
    expect(latest('c').destroyed).toBe(false);

    latest('a').hasUnsyncedChanges = false;
    act(() => latest('a').emit('unsyncedChanges', 0));
    expect(latest('a').destroyed).toBe(true);
  });

  it('beendet die Sitzung mit dem Tab, offene Änderungen gehen vorher hinaus', async () => {
    const { open } = renderApp();
    await open('a');
    await open('b');
    await open('c');
    latest('b').hasUnsyncedChanges = true;

    act(() => void useDesktopTabsStore.getState().closeTab(tabOf('a')));
    act(() => void useDesktopTabsStore.getState().closeTab(tabOf('b')));
    expect(latest('a').destroyed).toBe(true);
    expect(latest('b').destroyed).toBe(false);

    latest('b').hasUnsyncedChanges = false;
    act(() => latest('b').emit('unsyncedChanges', 0));
    expect(latest('b').destroyed).toBe(true);
  });

  it('beendet beim Abmelden und beim Kontowechsel alles', async () => {
    const { show, open } = renderApp();
    await open('a');
    latest('a').hasUnsyncedChanges = true;
    await open('b');
    show(null);
    act(() => signIn('u2'));
    expect(latest('a').destroyed).toBe(true);
    expect(latest('b').destroyed).toBe(true);
    expect(useDocSessionsStore.getState().sessions).toEqual([]);
  });

  it('hält kein Dokument, zu dem der Zugriff entzogen wurde', async () => {
    const { show, open } = renderApp();
    await open('a');
    await open('b');
    act(() => latest('a').emit('authenticationFailed', { reason: 'denied' }));
    expect(latest('a').destroyed).toBe(true);

    show('a');
    expect(session.provider).toBeNull();
    expect(session.syncGate).toBe('waiting');
    await waitFor(() => expect(connectionsTo('a')).toHaveLength(2));
  });

  it('lässt im Browser alles, wie es war', async () => {
    platform.desktop = false;
    const { open } = renderApp();
    await open('a');
    await open('b');
    expect(latest('a').destroyed).toBe(true);
    expect(useDocSessionsStore.getState().sessions).toEqual([]);
  });
});
