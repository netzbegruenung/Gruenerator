/**
 * The page decides when the editor may preview initial_state (only `?fresh=1`,
 * dropped once synced) and tells the user when the first sync drags on.
 */
import { act, useSyncExternalStore } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';

import { useAuthStore } from '../../stores/authStore';
import { renderWithProviders, screen } from '../../test-utils';

const collab = vi.hoisted(() => ({
  state: {
    ydoc: null as Y.Doc | null,
    provider: {
      connect: vi.fn(() => Promise.resolve()),
      configuration: { name: 'c1' },
      document: null as Y.Doc | null,
    },
    isSynced: false,
    isConnected: false,
    authError: null as string | null,
    isReadOnly: false,
  },
  tourEnabled: [] as boolean[],
  editorProps: [] as Array<{
    formatId?: string;
    collaborative?: { previewBeforeSync?: boolean };
    onInvitePeople?: () => void;
    accessSection?: (nav: unknown) => React.ReactNode;
    shareActions?: Array<{ id: string }>;
  }>,
  listeners: new Set<() => void>(),
}));

/** What `readInitialDocument` reports for the canvas's initial_state. */
const initialRead = vi.hoisted(() => ({
  refusal: null as null | { status: 'newer' | 'invalid' },
}));

function setSynced(isSynced: boolean) {
  collab.state = { ...collab.state, isSynced, isConnected: isSynced };
  collab.listeners.forEach((listener) => listener());
}

vi.mock('@gruenerator/canvas-editor', () => ({
  commitOpenTextEdit: () => {},
  getCanvasFormatOrDefault: (id: string) => ({ id }),
  isSlideFormat: (format: { id: string }) => format.id === 'slide-16-9',
  preloadCanvasTemplate: () => Promise.resolve(),
  readInitialDocument: () => ({ pages: null, refusal: initialRead.refusal }),
  MasterCanvasEditor: (props: {
    chromeCenter?: React.ReactNode;
    collaborative?: { previewBeforeSync?: boolean };
    onInvitePeople?: () => void;
  }) => {
    collab.editorProps.push(props);
    return <div>{props.chromeCenter}</div>;
  },
}));
vi.mock('@gruenerator/collab', () => ({
  getAuthErrorMessage: (reason: string) =>
    reason.includes('denied') ? 'Du hast keinen Zugriff mehr auf dieses Dokument.' : null,
  PresenceAvatars: () => null,
  useCollaboration: () =>
    useSyncExternalStore(
      (listener) => {
        collab.listeners.add(listener);
        return () => collab.listeners.delete(listener);
      },
      () => collab.state
    ),
  useCollaborators: () => [],
}));
const canvasUpdate = vi.hoisted(() =>
  vi.fn((_req: { params: { id: string }; body: { format?: string } }) =>
    Promise.resolve({ status: 200, body: {} })
  )
);
vi.mock('@gruenerator/shared/api', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getContractsClient: () => ({
    canvas: {
      update: canvasUpdate,
      get: () =>
        Promise.resolve({
          status: 200,
          body: {
            id: 'c1',
            title: 'Radwege',
            template_type: 'freeform',
            initial_state: {},
            format: 'post-portrait',
            created_by: 'u1',
            can_edit: true,
          },
        }),
    },
  }),
}));
vi.mock('../../components/common/LoginRequired/withAuthRequired', () => ({
  default: (component: unknown) => component,
}));
const handleUnauthorized = vi.hoisted(() => vi.fn(() => Promise.resolve('logout')));
vi.mock('../../components/utils/apiClient', () => ({ handleUnauthorized }));
vi.mock('../../hooks/useCollaborationConfig', () => ({ useCollaborationConfig: () => ({}) }));
vi.mock('../tours/useTourAutostart', () => ({
  useTourAutostart: (_id: string, enabled: boolean) => {
    collab.tourEnabled.push(enabled);
  },
}));
vi.mock('./WebCanvasEditorProvider', () => ({
  WebCanvasEditorProvider: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock('./components/CanvasShareAccess', () => ({
  CanvasShareAccess: ({ isOwner }: { isOwner: boolean }) => <div>access:{String(isOwner)}</div>,
}));
vi.mock('./components/CanvasShareToProject', () => ({ CanvasShareToProject: () => null }));
vi.mock('./components/SaveAsTemplateDialog', () => ({ SaveAsTemplateDialog: () => null }));

import CollabCanvasStudioPage from './CollabCanvasStudioPage';

function LocationProbe() {
  return <output data-testid="search">{useLocation().search}</output>;
}

function renderPage(route: string) {
  return renderWithProviders(
    <Routes>
      <Route
        path="/studio/canvas/:id"
        element={
          <>
            <CollabCanvasStudioPage />
            <LocationProbe />
          </>
        }
      />
    </Routes>,
    { route }
  );
}

const lastPreviewFlag = () => collab.editorProps.at(-1)?.collaborative?.previewBeforeSync;

beforeEach(() => {
  collab.state = {
    ...collab.state,
    isSynced: false,
    isConnected: false,
    authError: null,
    isReadOnly: false,
  };
  collab.tourEnabled = [];
  handleUnauthorized.mockClear();
  handleUnauthorized.mockResolvedValue('logout');
  collab.state.provider.connect.mockClear();
  const ydoc = new Y.Doc();
  collab.state = {
    ...collab.state,
    ydoc,
    provider: { ...collab.state.provider, configuration: { name: 'c1' }, document: ydoc },
  };
  canvasUpdate.mockClear();
  collab.editorProps = [];
  initialRead.refusal = null;
});

afterEach(() => {
  vi.useRealTimers();
});

describe('CollabCanvasStudioPage', () => {
  it('no longer opens the old people dialog, and offers the Ins-Projekt and mail actions', async () => {
    useAuthStore.setState({ user: { id: 'u1' } as never });
    renderPage('/studio/canvas/c1');
    await screen.findByText('Radwege');
    const props = collab.editorProps.at(-1);
    expect(props?.onInvitePeople).toBeUndefined();
    expect(props?.shareActions?.map((a) => a.id)).toEqual(['to-project', 'mail']);
  });

  it('tells the access section whether the viewer owns the canvas', async () => {
    useAuthStore.setState({ user: { id: 'u1' } as never });
    const owner = renderPage('/studio/canvas/c1');
    await screen.findByText('Radwege');
    const section = collab.editorProps.at(-1)?.accessSection;
    owner.unmount();
    expect(section).toBeTypeOf('function');

    useAuthStore.setState({ user: { id: 'u2' } as never });
    renderPage('/studio/canvas/c1');
    await screen.findByText('Radwege');
    const { render } = await import('@testing-library/react');
    const view = render(<>{collab.editorProps.at(-1)?.accessSection?.({})}</>);
    expect(await view.findByText('access:false')).toBeInTheDocument();
  });

  it('previews a fresh canvas and drops the flag from the URL once synced', async () => {
    renderPage('/studio/canvas/c1?fresh=1&embedded=1');
    await screen.findByText('Radwege');
    expect(lastPreviewFlag()).toBe(true);

    act(() => setSynced(true));
    expect(screen.getByTestId('search').textContent).toBe('?embedded=1');
    expect(lastPreviewFlag()).toBe(false);
  });

  it('opens no editor for a canvas saved by a newer version, and says so', async () => {
    initialRead.refusal = { status: 'newer' };
    renderPage('/studio/canvas/c1');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Dieses Design wurde mit einer neueren Version gespeichert und kann hier nicht bearbeitet werden. Aktualisiere die App oder lade die Seite neu.'
    );
    expect(collab.editorProps).toEqual([]);
  });

  it('shows no read-only notice to someone who can edit', async () => {
    renderPage('/studio/canvas/c1');
    await screen.findByText('Radwege');
    expect(screen.queryByRole('status', { name: /Nur Ansicht/ })).toBeNull();
    expect(screen.queryByText(/Nur Ansicht/)).toBeNull();
  });

  it('tells a viewer the canvas is read-only and starts no editing tour', async () => {
    collab.state = { ...collab.state, isReadOnly: true };
    renderPage('/studio/canvas/c1');
    expect(await screen.findByText(/Nur Ansicht/)).toHaveAttribute('role', 'status');
    expect(collab.tourEnabled.at(-1)).toBe(false);
  });

  it('enables the editing tour for a writer', async () => {
    renderPage('/studio/canvas/c1');
    await screen.findByText('Radwege');
    expect(collab.tourEnabled.at(-1)).toBe(true);
  });

  it('does not preview a canvas opened without the flag', async () => {
    renderPage('/studio/canvas/c1');
    await screen.findByText('Radwege');
    expect(lastPreviewFlag()).toBe(false);
  });

  it('says when the first sync drags on and reconnects on request', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { user } = renderPage('/studio/canvas/c1');
    await screen.findByText('Radwege');
    expect(screen.queryByRole('button', { name: 'Erneut verbinden' })).toBeNull();

    act(() => {
      vi.advanceTimersByTime(8000);
    });
    expect(screen.getAllByText('Verbindung dauert länger...').length).toBeGreaterThan(0);
    await user.click(screen.getByRole('button', { name: 'Erneut verbinden' }));
    expect(collab.state.provider.connect).toHaveBeenCalledTimes(1);
  });

  const failAuth = (reason: string) =>
    act(async () => {
      collab.state = { ...collab.state, authError: reason };
      collab.listeners.forEach((listener) => listener());
    });

  it('hands a collab auth failure to the session handler without a message on logout', async () => {
    renderPage('/studio/canvas/c1?embedded=1');
    await screen.findByText('Radwege');
    expect(handleUnauthorized).not.toHaveBeenCalled();

    await failAuth('permission-denied');
    expect(handleUnauthorized).toHaveBeenCalledWith('collab-auth');
    expect(handleUnauthorized).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('explains a rejection when the session is still alive and handles a later failure', async () => {
    handleUnauthorized.mockResolvedValue('retry');
    renderPage('/studio/canvas/c1');
    await screen.findByText('Radwege');

    await failAuth('permission-denied');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Du hast keinen Zugriff mehr auf dieses Dokument.'
    );
    expect(screen.queryByText('Radwege')).toBeNull();

    await failAuth('session');
    expect(handleUnauthorized).toHaveBeenCalledTimes(2);
  });

  // Größe ändern: undo, redo and a peer's resize move only the Y.Doc's format.
  it('follows the document format and brings the stored row along', async () => {
    useAuthStore.setState({ user: { id: 'u1' } as never });
    collab.state.ydoc!.getMap('meta').set('format', 'story-portrait');
    renderPage('/studio/canvas/c1');
    await screen.findByText('Radwege');
    expect(collab.editorProps.at(-1)?.formatId).toBe('post-portrait');

    await act(async () => setSynced(true));
    expect(collab.editorProps.at(-1)?.formatId).toBe('story-portrait');
    expect(canvasUpdate).toHaveBeenCalledWith({
      params: { id: 'c1' },
      body: { format: 'story-portrait' },
    });
  });

  it("never writes another room's format onto this canvas", async () => {
    useAuthStore.setState({ user: { id: 'u1' } as never });
    collab.state.ydoc!.getMap('meta').set('format', 'story-portrait');
    collab.state.provider = { ...collab.state.provider, configuration: { name: 'other' } };
    renderPage('/studio/canvas/c1');
    await screen.findByText('Radwege');
    await act(async () => setSynced(true));
    expect(collab.editorProps.at(-1)?.formatId).toBe('post-portrait');
    expect(canvasUpdate).not.toHaveBeenCalled();
  });
});
