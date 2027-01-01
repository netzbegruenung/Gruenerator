/**
 * A created PDF must OPEN in a new tab, not drop a file in the download folder.
 *
 * The asset endpoint is authenticated (cookies on web, Bearer on desktop), so
 * the bytes still have to go through the injected config fetch — the card can't
 * just be an <a href>. What must hold: the tab is opened synchronously on the
 * click (an async window.open is popup-blocked), it is then navigated to the
 * blob, and no download is triggered.
 */

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useArtifactLiveStore } from '../../stores/artifactLiveStore';
import { useChatConfigStore } from '../../stores/chatConfigStore';

import { DocumentCreatedCard } from './DocumentCreatedCard';

import type { DocumentCreatedData } from '../../types/messageMetadata';

const pdfDocument: DocumentCreatedData = {
  documentId: 'b3b6f307-90b7-465a-a5fe-d76ae8a0d69c.pdf',
  title: 'Fact Sheet – Wirtschaftswachstum Österreich 2026',
  subtype: 'pdf',
  url: '/api/chat-service/compute-assets/b3b6f307-90b7-465a-a5fe-d76ae8a0d69c.pdf',
};

const configFetch = vi.fn();
const openedTab = { location: { href: '' }, opener: {} as unknown, close: vi.fn() };
const windowOpen = vi.fn();
const createObjectURL = vi.fn(() => 'blob:mock-url');
const revokeObjectURL = vi.fn();

beforeEach(() => {
  configFetch.mockReset().mockResolvedValue({
    ok: true,
    blob: () => Promise.resolve(new Blob(['%PDF-1.7'], { type: 'application/pdf' })),
  });
  openedTab.location.href = '';
  openedTab.opener = {};
  openedTab.close.mockReset();
  windowOpen.mockReset().mockReturnValue(openedTab);
  createObjectURL.mockClear();
  revokeObjectURL.mockClear();

  vi.stubGlobal('open', windowOpen);
  vi.stubGlobal('URL', { ...URL, createObjectURL, revokeObjectURL });
  useChatConfigStore.setState({ fetch: configFetch as unknown as typeof globalThis.fetch });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('DocumentCreatedCard — PDF', () => {
  afterEach(() => {
    useArtifactLiveStore.setState({ activeArtifact: null, panelMounted: false });
  });

  it('opens the docked PDF in a new tab through the authenticated fetch', async () => {
    useArtifactLiveStore.setState({ panelMounted: true });
    render(<DocumentCreatedCard document={pdfDocument} />);

    await userEvent.click(screen.getByRole('button', { name: /neuem Tab/i }));

    expect(windowOpen).toHaveBeenCalledWith('', '_blank');
    expect(configFetch).toHaveBeenCalledWith(pdfDocument.url, { method: 'GET' });
    expect(screen.queryByRole('link', { name: /neuem Tab/i })).not.toBeInTheDocument();
  });

  it('docks the PDF in the panel when one is mounted, without opening a tab', async () => {
    useArtifactLiveStore.setState({ panelMounted: true });
    render(<DocumentCreatedCard document={pdfDocument} />);

    await userEvent.click(screen.getByRole('button', { name: /PDF öffnen/i }));

    expect(windowOpen).not.toHaveBeenCalled();
    expect(useArtifactLiveStore.getState().activeArtifact).toEqual({
      id: `document-${pdfDocument.documentId}`,
      type: 'document',
      documentId: pdfDocument.documentId,
      subtype: 'pdf',
      title: pdfDocument.title,
      url: pdfDocument.url,
    });
  });

  it('offers opening the PDF, not downloading it', () => {
    render(<DocumentCreatedCard document={pdfDocument} />);

    expect(screen.getByRole('button', { name: /PDF öffnen/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /herunterladen/i })).not.toBeInTheDocument();
  });

  it('opens the tab synchronously on the click, before the fetch resolves', async () => {
    // A window.open issued after `await` loses the user-gesture and is blocked,
    // so the handle must be claimed first and navigated later.
    let resolveFetch: (value: unknown) => void = () => {};
    configFetch.mockReturnValue(
      new Promise((resolve) => {
        resolveFetch = resolve;
      })
    );
    render(<DocumentCreatedCard document={pdfDocument} />);

    await userEvent.click(screen.getByRole('button', { name: /PDF öffnen/i }));

    expect(windowOpen).toHaveBeenCalledWith('', '_blank');

    resolveFetch({
      ok: true,
      blob: () => Promise.resolve(new Blob(['%PDF-1.7'], { type: 'application/pdf' })),
    });
  });

  it('navigates the opened tab to the fetched blob', async () => {
    render(<DocumentCreatedCard document={pdfDocument} />);

    await userEvent.click(screen.getByRole('button', { name: /PDF öffnen/i }));

    expect(configFetch).toHaveBeenCalledWith(pdfDocument.url, { method: 'GET' });
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(openedTab.location.href).toBe('blob:mock-url');
    // Severed so the PDF tab cannot reach back into the chat window.
    expect(openedTab.opener).toBeNull();
  });

  it('keeps the object URL alive so the viewer can load it', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<DocumentCreatedCard document={pdfDocument} />);

    await userEvent.click(screen.getByRole('button', { name: /PDF öffnen/i }));

    // Revoking immediately would blank the freshly opened tab.
    expect(revokeObjectURL).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-url');
    vi.useRealTimers();
  });

  it('closes the blank tab and reports when the asset is gone (90-day expiry)', async () => {
    configFetch.mockResolvedValue({ ok: false });
    render(<DocumentCreatedCard document={pdfDocument} />);

    await userEvent.click(screen.getByRole('button', { name: /PDF öffnen/i }));

    expect(openedTab.close).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/nicht mehr verfügbar/i)).toBeInTheDocument();
  });

  it('falls back to a direct open when the popup handle is null', async () => {
    windowOpen.mockReturnValue(null);
    render(<DocumentCreatedCard document={pdfDocument} />);

    await userEvent.click(screen.getByRole('button', { name: /PDF öffnen/i }));

    expect(windowOpen).toHaveBeenLastCalledWith('blob:mock-url', '_blank', 'noopener,noreferrer');
  });
});

describe('DocumentCreatedCard — collaborative documents', () => {
  const sheetDocument: DocumentCreatedData = {
    documentId: 'abc',
    title: 'Prognosen 2026',
    subtype: 'sheets',
    url: '/office/abc',
  };

  afterEach(() => {
    useArtifactLiveStore.setState({ activeArtifact: null, panelMounted: false });
  });

  describe('with the artifact panel mounted (/chat)', () => {
    beforeEach(() => {
      useArtifactLiveStore.setState({ panelMounted: true });
    });

    it('opens the sheet in the docked preview panel on click', async () => {
      render(<DocumentCreatedCard document={sheetDocument} />);

      await userEvent.click(screen.getByRole('button', { name: /Tabelle öffnen/i }));

      expect(useArtifactLiveStore.getState().activeArtifact).toEqual({
        id: 'document-abc',
        type: 'document',
        documentId: 'abc',
        subtype: 'sheets',
        title: 'Prognosen 2026',
        url: '/office/abc',
      });
    });

    it('keeps a secondary link to open the editor in a new tab', () => {
      render(<DocumentCreatedCard document={sheetDocument} />);

      const link = screen.getByRole('link', { name: /neuem Tab/i });
      expect(link).toHaveAttribute('href', '/office/abc');
      expect(link).toHaveAttribute('target', '_blank');
    });
  });

  describe('without a mounted artifact panel (Sheets/Docs/Presentations chats)', () => {
    // ArtifactPanel is only mounted on /chat. Everywhere else a store write
    // would do nothing visible, so the primary action must be a real link.
    it('renders the primary action as a plain link to the editor', () => {
      render(<DocumentCreatedCard document={sheetDocument} />);

      expect(screen.queryByRole('button', { name: /Tabelle öffnen/i })).not.toBeInTheDocument();
      const link = screen.getByRole('link', { name: /Tabelle öffnen/i });
      expect(link).toHaveAttribute('href', '/office/abc');
      expect(link).toHaveAttribute('target', '_blank');
    });

    it('never writes to the artifact store', async () => {
      render(<DocumentCreatedCard document={sheetDocument} />);

      await userEvent.click(screen.getByRole('link', { name: /Tabelle öffnen/i }));

      expect(useArtifactLiveStore.getState().activeArtifact).toBeNull();
    });
  });
});

describe('DocumentCreatedCard — Explainable', () => {
  const explainable: DocumentCreatedData = {
    documentId: 'e1',
    title: 'Was ist eine Schwammstadt?',
    subtype: 'explainable',
    url: '/erklaert/was-ist-eine-schwammstadt-abc123',
  };

  it('docks in the panel when one is mounted, keeping a new-tab link', async () => {
    useArtifactLiveStore.setState({ panelMounted: true });
    render(<DocumentCreatedCard document={explainable} />);

    await userEvent.click(screen.getByRole('button', { name: /Explainable öffnen/i }));

    expect(useArtifactLiveStore.getState().activeArtifact).toMatchObject({
      type: 'document',
      subtype: 'explainable',
      url: explainable.url,
    });
    expect(screen.getByRole('link', { name: /neuem Tab/i })).toHaveAttribute(
      'href',
      explainable.url
    );
    useArtifactLiveStore.setState({ activeArtifact: null, panelMounted: false });
  });

  it('links to its own page where no panel is mounted', () => {
    useArtifactLiveStore.setState({ panelMounted: false });
    render(<DocumentCreatedCard document={explainable} />);

    const link = screen.getByRole('link', { name: /Explainable öffnen/i });
    expect(link).toHaveAttribute('href', explainable.url);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('DocumentCreatedCard — Canvas-Präsentation', () => {
  const deck: DocumentCreatedData = {
    documentId: 'c1',
    title: 'Radwege',
    subtype: 'canvas',
    url: '/studio/canvas/c1',
  };

  it('reads as a presentation and opens the canvas studio URL', () => {
    useArtifactLiveStore.setState({ panelMounted: false });
    render(<DocumentCreatedCard document={deck} />);

    expect(screen.getByText('Präsentation')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Präsentation öffnen/i })).toHaveAttribute(
      'href',
      '/studio/canvas/c1'
    );
  });
});
