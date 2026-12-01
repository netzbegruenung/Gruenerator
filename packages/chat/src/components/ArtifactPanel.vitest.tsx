/**
 * The browser session gets its own branch in the panel: it is a live read-out,
 * not an HTML artifact — no download (there is nothing to download), no
 * "describe changes in chat" hint (the chat cannot edit a finished run), and
 * no blank sandboxed iframe. The HTML branch must stay exactly as it was.
 */

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useArtifactLiveStore } from '../stores/artifactLiveStore';
import { useChatConfigStore } from '../stores/chatConfigStore';

import { ArtifactPanel } from './ArtifactPanel';

afterEach(() => {
  useChatConfigStore.setState({ openArtifactShare: undefined, copyArtifactLink: undefined });
  useArtifactLiveStore.getState().setActiveArtifact(null);
});

describe('ArtifactPanel', () => {
  it('renders a browser session as the live view, badged „Browser"', () => {
    useArtifactLiveStore.getState().setActiveArtifact({
      id: 'bs-1',
      type: 'browser_session',
      title: 'gruene.de erkunden',
      startUrl: 'https://gruene.de',
      status: 'running',
      steps: [],
      screenshots: [],
      summary: null,
    });
    const { container } = render(<ArtifactPanel />);

    expect(screen.getByText('gruene.de erkunden')).toBeInTheDocument();
    expect(screen.getByText('Browser')).toBeInTheDocument();
    expect(screen.getByText('Browser startet …')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Herunterladen' })).toBeNull();
    expect(screen.queryByText(/Beschreibe Änderungen/)).toBeNull();
    expect(container.querySelector('iframe')).toBeNull();
  });

  it('still renders an HTML artifact in the sandboxed iframe with a download button', () => {
    useArtifactLiveStore.getState().setActiveArtifact({
      id: 'a-1',
      type: 'html',
      title: 'Seite',
      content: '<p>Hallo</p>',
    });
    const { container } = render(<ArtifactPanel />);

    expect(screen.getByText('HTML')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Herunterladen' })).toBeInTheDocument();
    expect(screen.queryByText(/Beschreibe Änderungen/)).toBeNull();
    expect(container.querySelector('iframe')).toHaveAttribute('sandbox', 'allow-scripts');
  });

  it('shows a sheet document with its kind label and an open-in-new-tab link', () => {
    useArtifactLiveStore.getState().setActiveArtifact({
      id: 'd-1',
      type: 'document',
      subtype: 'sheets',
      title: 'Budget',
      url: '/office/abc',
      documentId: 'abc',
    } as never);
    render(<ArtifactPanel />);

    expect(screen.getByText('Tabelle')).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /In neuem Tab öffnen/ });
    expect(link).toHaveAttribute('href', '/office/abc');
    expect(link).toHaveAttribute('target', '_blank');
  });

  describe('Escape inside the docked editor', () => {
    const openDoc = () => {
      useArtifactLiveStore.getState().setActiveArtifact({
        id: 'd-1',
        type: 'document',
        subtype: 'docs',
        title: 'Antrag',
        url: '/office/abc',
        documentId: 'abc',
      } as never);
      useArtifactLiveStore.getState().setExpanded(true);
      const { container } = render(<ArtifactPanel />);
      const iframe = container.querySelector('iframe')!;
      fireEvent.load(iframe);
      return iframe.contentWindow!;
    };
    const escape = (win: Window, consumed: boolean) => {
      const event = new (win as Window & typeof globalThis).KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true,
      });
      if (consumed) event.preventDefault();
      win.dispatchEvent(event);
    };

    it('leaves fullscreen when the editor did not use the key', () => {
      escape(openDoc(), false);
      expect(useArtifactLiveStore.getState().expanded).toBe(false);
    });

    it('stays in fullscreen when the editor consumed Escape (closing its own menu)', () => {
      escape(openDoc(), true);
      expect(useArtifactLiveStore.getState().expanded).toBe(true);
    });
  });

  describe('Teilen', () => {
    const doc = {
      id: 'd-1',
      type: 'document',
      subtype: 'sheets',
      title: 'Budget',
      url: '/office/abc',
      documentId: 'abc',
    } as never;

    it('is absent without the host callback', () => {
      useArtifactLiveStore.getState().setActiveArtifact(doc);
      render(<ArtifactPanel />);
      expect(screen.queryByRole('button', { name: /Teilen/ })).toBeNull();
    });

    it('opens the document share target', () => {
      const open = vi.fn();
      useChatConfigStore.setState({ openArtifactShare: open });
      useArtifactLiveStore.getState().setActiveArtifact(doc);
      render(<ArtifactPanel />);
      fireEvent.click(screen.getByRole('button', { name: /Teilen/ }));
      expect(open).toHaveBeenCalledWith({
        kind: 'document',
        documentId: 'abc',
        title: 'Budget',
        subtype: 'sheets',
      });
    });
  });

  describe('PDF and explainable documents', () => {
    it('keeps a #fragment after the embedded flag', () => {
      useArtifactLiveStore.getState().setActiveArtifact({
        id: 'document-e1',
        type: 'document',
        subtype: 'explainable',
        title: 'X',
        url: '/erklaert/x#a',
        documentId: 'e1',
      } as never);
      const { container } = render(<ArtifactPanel />);

      expect(container.querySelector('iframe')).toHaveAttribute(
        'src',
        '/erklaert/x?embedded=true#a'
      );
    });

    it('toasts when the PDF new-tab action finds the asset gone', async () => {
      const notify = vi.fn();
      useChatConfigStore.setState({
        notify,
        fetch: vi.fn().mockResolvedValue({ ok: false, status: 404 }) as never,
      });
      vi.stubGlobal('open', vi.fn().mockReturnValue(null));
      useArtifactLiveStore.getState().setActiveArtifact({
        id: 'document-y.pdf',
        type: 'document',
        subtype: 'pdf',
        title: 'Weg',
        url: '/api/y.pdf',
        documentId: 'y.pdf',
      } as never);
      render(<ArtifactPanel />);

      fireEvent.click(screen.getByRole('button', { name: /In neuem Tab öffnen/ }));

      await waitFor(() =>
        expect(notify).toHaveBeenCalledWith('error', 'PDF nicht mehr verfügbar', undefined)
      );
      useChatConfigStore.setState({ notify: undefined });
      vi.unstubAllGlobals();
    });

    it('docks an explainable as an embedded iframe', () => {
      useArtifactLiveStore.getState().setActiveArtifact({
        id: 'document-e1',
        type: 'document',
        subtype: 'explainable',
        title: 'Schwammstadt',
        url: '/erklaert/schwammstadt-abc123',
        documentId: 'e1',
      } as never);
      const { container } = render(<ArtifactPanel />);

      const src = container.querySelector('iframe')?.getAttribute('src') ?? '';
      expect(src.endsWith('?embedded=true')).toBe(true);
      expect(src.startsWith('/erklaert/schwammstadt-abc123')).toBe(true);
    });

    it('docks a PDF as a blob viewer and offers no share action', async () => {
      const open = vi.fn();
      useChatConfigStore.setState({
        openArtifactShare: open,
        fetch: vi.fn().mockResolvedValue({
          ok: true,
          blob: () => Promise.resolve(new Blob(['%PDF'], { type: 'application/pdf' })),
        }) as unknown as typeof globalThis.fetch,
      });
      vi.stubGlobal('URL', { ...URL, createObjectURL: () => 'blob:pdf', revokeObjectURL: vi.fn() });
      useArtifactLiveStore.getState().setActiveArtifact({
        id: 'document-x.pdf',
        type: 'document',
        subtype: 'pdf',
        title: 'Fact Sheet',
        url: '/api/chat-service/compute-assets/x.pdf',
        documentId: 'x.pdf',
      } as never);
      render(<ArtifactPanel />);

      expect(await screen.findByTitle('Fact Sheet')).toHaveAttribute('src', 'blob:pdf');
      expect(screen.getByRole('button', { name: /In neuem Tab öffnen/ })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Teilen/ })).toBeNull();
      vi.unstubAllGlobals();
    });
  });
});

describe('Exportieren und Link kopieren', () => {
  const open = (subtype: string) => {
    useArtifactLiveStore.getState().setActiveArtifact({
      id: 'd-1',
      type: 'document',
      subtype,
      title: 'Titel',
      url: '/office/abc',
      documentId: 'abc',
    } as never);
    const view = render(<ArtifactPanel />);
    fireEvent.keyDown(screen.getByRole('button', { name: /Titel/ }), { key: 'Enter' });
    return view;
  };
  const openExport = () =>
    fireEvent.keyDown(screen.getByRole('menuitem', { name: /Exportieren/ }), { key: 'ArrowRight' });

  it('posts the export command to the iframe, own origin only', async () => {
    const view = open('docs');
    const iframe = view.container.querySelector('iframe')!;
    const post = vi.spyOn(iframe.contentWindow!, 'postMessage');
    openExport();
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Als Word (.docx)' }));
    expect(post).toHaveBeenCalledWith(
      { source: 'gruenerator-artifact-panel', command: 'export', format: 'docx' },
      window.location.origin
    );
    expect(screen.queryByRole('menuitem', { name: 'Als Excel (.xlsx)' })).toBeNull();
  });

  it('tells the iframe to refresh its meta after the title changes, not on open', () => {
    const view = open('docs');
    const iframe = view.container.querySelector('iframe')!;
    const post = vi.spyOn(iframe.contentWindow!, 'postMessage');
    expect(post).not.toHaveBeenCalled();
    act(() => {
      useArtifactLiveStore.setState((state) => ({
        activeArtifact: state.activeArtifact && { ...state.activeArtifact, title: 'Neu' },
      }));
    });
    expect(post).toHaveBeenCalledWith(
      { source: 'gruenerator-artifact-panel', command: 'refresh_meta' },
      window.location.origin
    );
  });

  it('keeps a highlight request until the iframe has loaded, then posts it once', () => {
    const view = open('docs');
    const iframe = view.container.querySelector('iframe')!;
    const post = vi.spyOn(iframe.contentWindow!, 'postMessage');
    act(() => useArtifactLiveStore.getState().requestHighlight('abc', ['Er wächst.']));
    expect(post).not.toHaveBeenCalled();
    expect(useArtifactLiveStore.getState().highlightRequest).not.toBeNull();
    act(() => {
      iframe.dispatchEvent(new Event('load'));
    });
    expect(post).toHaveBeenCalledWith(
      {
        source: 'gruenerator-artifact-panel',
        command: 'highlight_passages',
        passages: ['Er wächst.'],
      },
      window.location.origin
    );
    expect(useArtifactLiveStore.getState().highlightRequest).toBeNull();
  });

  it('drops a highlight request for another document, or from before the panel was there', () => {
    useArtifactLiveStore.getState().requestHighlight('abc', ['x']);
    expect(useArtifactLiveStore.getState().highlightRequest).toBeNull();
    open('docs');
    useArtifactLiveStore.getState().requestHighlight('other', ['x']);
    expect(useArtifactLiveStore.getState().highlightRequest).toBeNull();
  });

  it('expires a highlight request nobody consumed within 30 s', () => {
    const view = open('docs');
    const iframe = view.container.querySelector('iframe')!;
    const post = vi.spyOn(iframe.contentWindow!, 'postMessage');
    const now = vi.spyOn(Date, 'now');
    now.mockReturnValue(1_000_000);
    act(() => useArtifactLiveStore.getState().requestHighlight('abc', ['Er wächst.']));
    expect(useArtifactLiveStore.getState().highlightRequest).not.toBeNull();
    now.mockReturnValue(1_031_000);
    act(() => {
      iframe.dispatchEvent(new Event('load'));
    });
    now.mockRestore();
    expect(post).not.toHaveBeenCalled();
    expect(useArtifactLiveStore.getState().highlightRequest).toBeNull();
  });

  it('has no Exportieren when the document is not rendered in the iframe', () => {
    useArtifactLiveStore.getState().setActiveArtifact({
      id: 'd-2',
      type: 'document',
      subtype: 'docs',
      title: 'Titel',
      url: 'https://evil.example/office/abc',
      documentId: 'abc',
    } as never);
    render(<ArtifactPanel />);
    fireEvent.keyDown(screen.getByRole('button', { name: /Titel/ }), { key: 'Enter' });
    expect(screen.queryByRole('menuitem', { name: /Exportieren/ })).toBeNull();
  });

  it('offers only Excel for a sheet', async () => {
    open('sheets');
    openExport();
    expect(await screen.findByRole('menuitem', { name: 'Als Excel (.xlsx)' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Als PDF' })).toBeNull();
  });

  it('lists „Als PDF“ next to Word for a document', async () => {
    open('docs');
    openExport();
    expect(await screen.findByRole('menuitem', { name: 'Als PDF' })).toBeInTheDocument();
  });

  it('has no „Link kopieren“ without the host callback, and calls it with one', () => {
    const { unmount } = open('docs');
    expect(screen.queryByRole('menuitem', { name: /Link kopieren/ })).toBeNull();
    unmount();
    const copy = vi.fn(async () => true);
    useChatConfigStore.setState({ copyArtifactLink: copy });
    open('docs');
    fireEvent.click(screen.getByRole('menuitem', { name: /Link kopieren/ }));
    expect(copy).toHaveBeenCalledWith({
      kind: 'document',
      documentId: 'abc',
      title: 'Titel',
      subtype: 'docs',
    });
  });
});

describe('stale card title', () => {
  const card = (subtype: string) =>
    useArtifactLiveStore.getState().setActiveArtifact({
      id: 'document-abc',
      type: 'document',
      subtype,
      title: 'Alt',
      url: '/office/abc',
      documentId: 'abc',
    });

  it('replaces the card title with the current one, in panel and history', async () => {
    const fetch = vi.fn(async (_url: string) => new Response(JSON.stringify({ title: 'Neu' })));
    useChatConfigStore.setState({ fetch });
    card('docs');
    render(<ArtifactPanel />);
    await waitFor(() => expect(useArtifactLiveStore.getState().activeArtifact?.title).toBe('Neu'));
    const entry = useArtifactLiveStore.getState().history[0];
    expect(entry.kind === 'artifact' && entry.artifact.title).toBe('Neu');
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][0]).toBe('/api/docs/abc');
  });

  it('keeps the card title when the request fails', async () => {
    const fetch = vi.fn(async () => new Response('{}', { status: 500 }));
    useChatConfigStore.setState({ fetch });
    card('docs');
    render(<ArtifactPanel />);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(useArtifactLiveStore.getState().activeArtifact?.title).toBe('Alt');
  });

  it('also re-reads the title of a chat deck (canvas subtype)', async () => {
    const fetch = vi.fn(async (_url: string) => new Response(JSON.stringify({ title: 'Neu' })));
    useChatConfigStore.setState({ fetch });
    card('canvas');
    render(<ArtifactPanel />);
    await waitFor(() => expect(useArtifactLiveStore.getState().activeArtifact?.title).toBe('Neu'));
    expect(fetch.mock.calls[0][0]).toBe('/api/docs/abc');
  });

  it('makes no request for a pdf', () => {
    const fetch = vi.fn(async (_url: string) => new Response('{}', { status: 404 }));
    useChatConfigStore.setState({ fetch });
    card('pdf');
    render(<ArtifactPanel />);
    expect(fetch.mock.calls.filter(([url]) => String(url).startsWith('/api/docs/'))).toEqual([]);
  });
});
