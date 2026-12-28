import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useSyncExternalStore, type ReactNode } from 'react';
import { MemoryRouter, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { seededDoc } from '../draft/testDoc';

const nativeBar = vi.hoisted(() => ({
  current: null as null | { enabled: boolean; useBar: (options: unknown) => unknown },
}));
const hoisted = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  return {
    site: { current: {} as Record<string, unknown> },
    session: { current: {} as Record<string, unknown> },
    listeners,
    refetch: vi.fn(),
  };
});

function setSession(next: Record<string, unknown>) {
  hoisted.session.current = next;
  act(() => hoisted.listeners.forEach((l) => l()));
}

vi.mock('../hooks/useSite', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSite: () => hoisted.site.current,
  useSiteByHandle: () => hoisted.site.current,
  useSiteLocale: () => 'de-DE',
  CurrentSiteProvider: ({ children }: { children: ReactNode }) => children,
  useSiteMutations: () => ({ togglePublish: vi.fn(), deleteSite: vi.fn() }),
}));
vi.mock('../draft/useSiteDraftSession', () => ({
  useSiteDraftSession: () =>
    useSyncExternalStore(
      (l) => {
        hoisted.listeners.add(l);
        return () => hoisted.listeners.delete(l);
      },
      () => hoisted.session.current
    ),
}));
vi.mock('../hooks/useSiteLanguages', () => ({ useLanguagesEnabled: () => false }));
// The canvas asks the blog for its published articles; none here.
vi.mock('../blog/blogApi', () => ({
  useLatestPostsPreview: () => [],
  useSitePosts: () => ({ data: { posts: [] }, isError: false }),
}));
vi.mock('../SitesContext', () => ({
  useAuth: () => ({ user: { id: 'u1', display_name: 'Anna Beispiel', locale: 'de-DE' } }),
  useSitesPaths: () => ({
    overview: '/sites',
    create: '/sites/erstellen',
    site: (handle: string) => `/sites/${handle}`,
  }),
  useSitesAssistant: () => null,
  useSitesNativeEditorBar: () => nativeBar.current,
}));
vi.mock('../preview/SitePreviewFrame', () => ({ SitePreviewFrame: () => <div /> }));

import { EditPage } from './EditPage';

import type * as Y from 'yjs';

function EditAtParam({ onExit }: { onExit?: () => void }) {
  return <EditPage handle={useParams<{ handle: string }>().handle ?? ''} onExit={onExit} />;
}

function Where() {
  return <span data-testid="pfad">{useLocation().pathname}</span>;
}

/** The editor under /sites/<handle>, with the overview one step behind it. */
function renderAt(handle = 'anna', onExit?: () => void) {
  return render(
    <MemoryRouter initialEntries={['/sites', `/sites/${handle}`]} initialIndex={1}>
      <Routes>
        <Route path="/sites" element={<Where />} />
        <Route
          path="/sites/:handle"
          element={
            <>
              <Where />
              <EditAtParam onExit={onExit} />
            </>
          }
        />
      </Routes>
    </MemoryRouter>
  );
}

const siteRow = { id: 's1', subdomain: 'anna', legal: null };

function setSite(over: Record<string, unknown>) {
  hoisted.site.current = {
    site: null,
    role: 'admin',
    group: null,
    locale: 'de-DE',
    isLoading: false,
    error: null,
    refetch: hoisted.refetch,
    ...over,
  };
}

function unloadCancelled(): boolean {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

describe('EditPage', () => {
  beforeEach(() => {
    hoisted.refetch.mockReset();
  });

  it('a load error shows the error state with retry, not the create screen', async () => {
    setSite({ error: new Error('boom') });
    renderAt();
    expect(
      screen.getByRole('heading', { name: 'Deine Website konnte nicht geladen werden' })
    ).toBeInTheDocument();
    expect(screen.queryByText('Erstell-Ablauf')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }));
    expect(hoisted.refetch).toHaveBeenCalledTimes(1);
  });

  it('no site under the address shows not found with a way to the overview', async () => {
    setSite({});
    renderAt('bert');
    expect(screen.getByRole('heading', { name: 'Website nicht gefunden' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Zu deinen Websites' }));
    expect(screen.getByTestId('pfad')).toHaveTextContent('/sites');
  });

  it('leaves through onExit from an unknown address (app WebView)', async () => {
    setSite({});
    const onExit = vi.fn();
    renderAt('bert', onExit);
    await userEvent.click(screen.getByRole('button', { name: 'Zu deinen Websites' }));
    expect(onExit).toHaveBeenCalledOnce();
    expect(screen.getByTestId('pfad')).toHaveTextContent('/sites/bert');
  });

  it('moves to the current address when the site answers under another one', () => {
    setSite({ site: siteRow });
    hoisted.session.current = { state: 'preparing' };
    renderAt('s1');
    expect(screen.getByTestId('pfad')).toHaveTextContent('/sites/anna');
  });

  it('shows only a save problem in the editor header, and warns on leave only while unsynced', () => {
    setSite({ site: siteRow });
    const ydoc: Y.Doc = seededDoc({});
    hoisted.session.current = { state: 'ready', ydoc, provider: {}, save: 'saving' };
    renderAt();
    // Saving is the normal case: nothing to read in the bar.
    expect(screen.queryByText('Wird gespeichert …', { ignore: '.sr-only' })).toBeNull();
    expect(unloadCancelled()).toBe(true);

    setSession({ state: 'ready', ydoc, provider: {}, save: 'saved' });
    expect(screen.queryByText('Gespeichert', { ignore: '.sr-only' })).toBeNull();
    expect(unloadCancelled()).toBe(false);

    setSession({ state: 'ready', ydoc, provider: {}, save: 'offline' });
    expect(
      screen.getByText('Offline – Änderungen bleiben auf diesem Gerät', { ignore: '.sr-only' })
    ).toBeInTheDocument();
    expect(unloadCancelled()).toBe(true);
  });

  it('an unavailable draft shows its own message and retries the session', async () => {
    const retry = vi.fn();
    setSite({ site: siteRow });
    hoisted.session.current = { state: 'unavailable', retry };
    renderAt();
    expect(
      screen.getByRole('heading', { name: 'Der Entwurf ist gerade nicht erreichbar' })
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }));
    expect(retry).toHaveBeenCalledTimes(1);
    expect(unloadCancelled()).toBe(false);
  });

  it('the back button leads to the overview', async () => {
    setSite({ site: siteRow });
    hoisted.session.current = {
      state: 'ready',
      ydoc: seededDoc({}),
      provider: {},
      save: 'saved',
    };
    renderAt();
    expect(screen.queryByText('Grünerator Sites')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Zurück' }));
    expect(screen.getByTestId('pfad')).toHaveTextContent('/sites');
  });

  it('the back button leaves Sites instead when the host asks for it (app WebView)', async () => {
    setSite({ site: siteRow });
    hoisted.session.current = {
      state: 'ready',
      ydoc: seededDoc({}),
      provider: {},
      save: 'saved',
    };
    const onExit = vi.fn();
    renderAt('anna', onExit);
    await userEvent.click(screen.getByRole('button', { name: 'Zurück' }));
    expect(onExit).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('pfad')).toHaveTextContent('/sites/anna');
  });

  it('an admin sees publishing and sharing, no banner', async () => {
    setSite({ site: siteRow, role: 'admin' });
    hoisted.session.current = { state: 'ready', ydoc: seededDoc({}), provider: {}, save: 'saved' };
    renderAt();
    expect(screen.getByRole('button', { name: 'Veröffentlichen' })).toBeInTheDocument();
    // A one-pager without extras has nowhere to go: its name is no button.
    expect(screen.queryByRole('button', { name: 'Mustermensch' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Weitere Aktionen' }));
    const items = await screen.findAllByRole('menuitem');
    expect(items.map((item) => item.textContent)).toEqual(['Vorschau', 'Teilen & Zugriff']);
    expect(screen.queryByText('Veröffentlichen können nur Admins.')).not.toBeInTheDocument();
  });

  it('leaves title, undo and publish to the app bar when it draws them', () => {
    const useBar = vi.fn();
    nativeBar.current = { enabled: true, useBar };
    setSite({ site: siteRow, role: 'admin' });
    hoisted.session.current = { state: 'ready', ydoc: seededDoc({}), provider: {}, save: 'saved' };
    renderAt();
    nativeBar.current = null;
    expect(screen.queryByRole('button', { name: 'Veröffentlichen' })).toBeNull();
    const reported = useBar.mock.lastCall?.[0] as {
      canEdit: boolean;
      history?: { canUndo: boolean };
      primaryAction?: { id: string; label: string };
      actions?: { id: string }[];
    };
    expect(reported).toMatchObject({
      canEdit: true,
      history: { canUndo: false },
      primaryAction: { id: 'publish', label: 'Veröffentlichen' },
    });
    expect(reported.actions?.map((action) => action.id)).toEqual(['preview', 'share']);
  });

  it.each(['editor', 'viewer'])(
    '%s sees the banner and the preview, but no publish or share button',
    (role) => {
      setSite({ site: siteRow, role });
      hoisted.session.current = {
        state: 'ready',
        ydoc: seededDoc({}),
        provider: {},
        save: 'saved',
      };
      renderAt();
      expect(screen.getByText('Veröffentlichen können nur Admins.')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Veröffentlichen' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Teilen' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Weitere Aktionen' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Vorschau' })).toBeInTheDocument();
    }
  );

  it('an editor has the Einstellungen too (colours and support only)', () => {
    hoisted.session.current = { state: 'ready', ydoc: seededDoc({}), provider: {}, save: 'saved' };
    setSite({ site: siteRow, role: 'editor' });
    renderAt();
    expect(screen.getByRole('button', { name: 'Einstellungen' })).toBeInTheDocument();
  });

  it('a viewer has no sidebar at all', () => {
    hoisted.session.current = { state: 'ready', ydoc: seededDoc({}), provider: {}, save: 'saved' };
    setSite({ site: siteRow, role: 'viewer' });
    renderAt();
    expect(screen.queryByRole('button', { name: 'Einstellungen' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Bausteine hinzufügen' })).not.toBeInTheDocument();
  });
});
