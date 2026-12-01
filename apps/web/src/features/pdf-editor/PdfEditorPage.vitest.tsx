import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { http, HttpResponse } from 'msw';
import { Route, Routes } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as Y from 'yjs';

import { server } from '../../test/msw-server';
import { act, axe, renderWithProviders, screen, waitFor } from '../../test-utils';

import { useFillStore } from './fill/fillStore';
import { transactLocal } from './pdfMutations';
import { seededDoc, setFieldValue } from './testFixtures';

const toast = vi.hoisted(() => ({ warning: vi.fn(), error: vi.fn() }));
vi.mock('sonner', () => ({ toast }));

const collab = vi.hoisted(() => ({ isReadOnly: false, ydoc: null as unknown }));
vi.mock('./usePdfCollab', () => ({
  usePdfCollab: () => ({
    ydoc: collab.ydoc,
    provider: { awareness: null, connect: () => undefined },
    isConnected: true,
    isSynced: true,
    isLocalLoaded: true,
    isReadOnly: collab.isReadOnly,
    authError: null,
  }),
}));

const pdfJs = vi.hoisted(() => ({ loadPdfJs: vi.fn(() => new Promise(() => undefined)) }));
vi.mock('../notebook/citation-pdf/pdfDocument', () => pdfJs);

import PdfEditorPage from './PdfEditorPage';

const ID = '22222222-2222-4222-8222-222222222222';

function renderPage(mode: 'member' | 'guest' = 'member') {
  return renderWithProviders(
    <Routes>
      <Route path="/pdf/:id" element={<PdfEditorPage mode={mode} />} />
    </Routes>,
    { route: `/pdf/${ID}` }
  );
}

function serve(canWrite = true) {
  server.use(
    http.get('*/api/pdf-documents/:id', () =>
      HttpResponse.json({ title: 'Antrag', sources: [], canWrite })
    )
  );
}

describe('PdfEditorPage', () => {
  beforeAll(() => {
    setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
  });

  beforeEach(() => {
    collab.isReadOnly = false;
    collab.ydoc = seededDoc() as Y.Doc;
    toast.warning.mockReset();
    toast.error.mockReset();
  });

  it.each(['member', 'guest'] as const)('preloads pdf.js on mount (%s)', async (mode) => {
    serve();
    pdfJs.loadPdfJs.mockClear();
    renderPage(mode);
    await waitFor(() => expect(pdfJs.loadPdfJs).toHaveBeenCalled());
  });

  it('shows the title and the toolbar', async () => {
    serve();
    const { user } = renderPage();
    expect(await screen.findByText('Antrag')).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Bearbeiten' }));
    expect(await screen.findByRole('toolbar', { name: 'Werkzeuge' })).toBeInTheDocument();
  });

  it('offers the mode switch for a form and starts in "Ausfüllen"', async () => {
    serve();
    renderPage();
    const fill = await screen.findByRole('button', { name: 'Ausfüllen' });
    await waitFor(() => expect(fill).toHaveAttribute('aria-pressed', 'true'));
    expect(screen.getByRole('tab', { name: 'Felder' })).toBeInTheDocument();
  });

  it('opens the sidebar as an overlay below md and closes it again', async () => {
    serve();
    const { user } = renderPage();
    const sidebar = await screen.findByRole('complementary', { name: 'Seitenleiste' });
    expect(sidebar.className).not.toContain('max-md:fixed');
    await user.click(screen.getByRole('button', { name: 'Seitenleiste' }));
    expect(sidebar.className).toContain('max-md:fixed');
    await user.click(screen.getByRole('button', { name: 'Seitenleiste schließen' }));
    expect(sidebar.className).not.toContain('max-md:fixed');
  });

  it('closes the sidebar overlay with Escape and returns focus to its button', async () => {
    serve();
    const { user } = renderPage();
    const sidebar = await screen.findByRole('complementary', { name: 'Seitenleiste' });
    const opener = screen.getByRole('button', { name: 'Seitenleiste' });
    await user.click(opener);
    await waitFor(() => expect(screen.getByRole('tab', { selected: true })).toHaveFocus());
    await user.keyboard('{Escape}');
    expect(sidebar.className).not.toContain('max-md:fixed');
    expect(opener).toHaveFocus();
  });

  it('opens the sidebar when a field box on the page is tapped', async () => {
    serve();
    renderPage();
    const sidebar = await screen.findByRole('complementary', { name: 'Seitenleiste' });
    act(() => useFillStore.getState().reveal('f1'));
    await waitFor(() => expect(sidebar.className).toContain('max-md:fixed'));
  });

  describe('guest', () => {
    function serveGuest() {
      server.use(
        http.get('*/api/pdf-documents/public/:id', () =>
          HttpResponse.json({ title: 'Antrag', sources: [], canWrite: false })
        )
      );
    }

    it('shows the pages and the download button without chat, comments and tools', async () => {
      serveGuest();
      renderPage('guest');
      expect(await screen.findByText('Antrag')).toBeInTheDocument();
      expect(await screen.findByRole('button', { name: 'Herunterladen' })).toBeInTheDocument();
      expect(screen.getByText('Lesezugriff')).toBeInTheDocument();
      expect(screen.queryByRole('tab', { name: 'Chat' })).toBeNull();
      expect(screen.queryByRole('tab', { name: 'Kommentare' })).toBeNull();
      expect(screen.queryByRole('toolbar', { name: 'Werkzeuge' })).toBeNull();
      expect(screen.queryByRole('group', { name: 'Modus' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Teilen' })).toBeNull();
    });

    it('downloads from the public export, plainly', async () => {
      serveGuest();
      URL.createObjectURL = vi.fn(() => 'blob:x');
      URL.revokeObjectURL = vi.fn();
      let hit = '';
      server.use(
        http.get('*/api/pdf-documents/public/:id/export', ({ request }) => {
          hit = new URL(request.url).pathname + new URL(request.url).search;
          return HttpResponse.arrayBuffer(new ArrayBuffer(4), {
            headers: { 'Content-Type': 'application/pdf' },
          });
        })
      );
      const { user } = renderPage('guest');
      await user.click(await screen.findByRole('button', { name: 'Herunterladen' }));
      await waitFor(() => expect(hit).toBe(`/api/pdf-documents/public/${ID}/export`));
    });
  });

  it('has no toolbar for read access', async () => {
    collab.isReadOnly = true;
    serve(false);
    renderPage();
    expect(await screen.findByText('Lesezugriff')).toBeInTheDocument();
    expect(screen.queryByRole('toolbar', { name: 'Werkzeuge' })).toBeNull();
  });

  it('names the skipped fields after a download', async () => {
    serve();
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    server.use(
      http.get('*/api/pdf-documents/:id/export', () =>
        HttpResponse.arrayBuffer(new ArrayBuffer(4), {
          headers: { 'X-Skipped-Unconfirmed': '2', 'Content-Type': 'application/pdf' },
        })
      )
    );
    const { user } = renderPage();
    await user.click(await screen.findByRole('button', { name: 'Herunterladen' }));
    await waitFor(() =>
      expect(toast.warning).toHaveBeenCalledWith(
        '2 Felder sind nicht im PDF, weil ihre Position noch nicht geprüft ist.'
      )
    );
  });

  describe('download menu', () => {
    const serveComments = (resolved: boolean[]) =>
      server.use(
        http.get('*/api/pdf-documents/:id/comments', () =>
          HttpResponse.json({
            comments: resolved.map((r, i) => ({
              id: `33333333-3333-4333-8333-${String(i).padStart(12, '0')}`,
              parentId: null,
              pageId: '44444444-4444-4444-8444-444444444444',
              x: 1,
              y: 2,
              authorId: null,
              authorName: 'Anna',
              body: 'Hinweis',
              resolved: r,
              createdAt: '2026-12-01T10:00:00.000Z',
            })),
          })
        )
      );

    it('is a plain button without open comments', async () => {
      serve();
      serveComments([true]);
      renderPage();
      const btn = await screen.findByRole('button', { name: 'Herunterladen' });
      await new Promise((r) => setTimeout(r, 50));
      expect(btn).not.toHaveAttribute('aria-haspopup');
    });

    it('offers the download with comments only when a comment is open', async () => {
      serve();
      serveComments([false]);
      let query = '';
      URL.createObjectURL = vi.fn(() => 'blob:x');
      URL.revokeObjectURL = vi.fn();
      server.use(
        http.get('*/api/pdf-documents/:id/export', ({ request }) => {
          query = new URL(request.url).search;
          return HttpResponse.arrayBuffer(new ArrayBuffer(4), {
            headers: { 'X-Dropped-Comments': '2', 'Content-Type': 'application/pdf' },
          });
        })
      );
      const { user } = renderPage();
      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Herunterladen' })).toHaveAttribute(
          'aria-haspopup',
          'menu'
        )
      );
      await user.click(screen.getByRole('button', { name: 'Herunterladen' }));
      const items = await screen.findAllByRole('menuitem');
      expect(items.map((i) => i.textContent)).toEqual([
        'Herunterladen',
        'Mit Kommentaren herunterladen',
      ]);
      expect(await axe(screen.getByRole('menu'))).toHaveNoViolations();
      await user.click(items[1]);
      await waitFor(() => expect(query).toBe('?comments=1'));
      await waitFor(() =>
        expect(toast.warning).toHaveBeenCalledWith(
          '2 Kommentare lagen in einem geschwärzten Bereich und fehlen im PDF.'
        )
      );
    });
  });

  it('undoes and redoes with the keyboard, but not while typing', async () => {
    serve();
    const doc = collab.ydoc as Y.Doc;
    const { user } = renderPage();
    const undoBtn = await screen.findByRole('button', { name: 'Rückgängig' });
    expect(undoBtn).toBeDisabled();
    act(() => transactLocal(doc, () => setFieldValue(doc, 'Anna')));
    await waitFor(() => expect(undoBtn).toBeEnabled());

    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();
    await user.keyboard('{Control>}z{/Control}');
    expect(undoBtn).toBeEnabled();
    input.remove();

    await user.keyboard('{Control>}z{/Control}');
    await waitFor(() => expect(undoBtn).toBeDisabled());
    const redoBtn = screen.getByRole('button', { name: 'Wiederholen' });
    expect(redoBtn).toBeEnabled();
    await user.keyboard('{Control>}{Shift>}z{/Shift}{/Control}');
    await waitFor(() => expect(undoBtn).toBeEnabled());
    await user.keyboard('{Control>}z{/Control}');
    await user.keyboard('{Control>}y{/Control}');
    await waitFor(() => expect(undoBtn).toBeEnabled());
  });

  it('ignores the keyboard shortcuts for read access', async () => {
    collab.isReadOnly = true;
    serve(false);
    const doc = collab.ydoc as Y.Doc;
    const { user } = renderPage();
    await screen.findByText('Lesezugriff');
    transactLocal(doc, () => setFieldValue(doc, 'Anna'));
    await user.keyboard('{Control>}z{/Control}');
    expect(doc.getMap('pdfFieldStates').size).toBe(1);
  });

  it('renames the document through the docs endpoint', async () => {
    serve();
    let body: unknown = null;
    server.use(
      http.put('*/api/docs/:id', async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ id: ID, title: 'Neu' });
      })
    );
    const { user } = renderPage();
    await user.click(await screen.findByText('Antrag'));
    const input = (await screen.findAllByRole('textbox'))[0]!;
    await user.clear(input);
    await user.type(input, 'Neu{Enter}');
    await waitFor(() => expect(body).toEqual({ title: 'Neu' }));
  });

  it('has no axe violations', async () => {
    serve();
    const { container, user } = renderPage();
    await user.click(await screen.findByRole('button', { name: 'Bearbeiten' }));
    await screen.findByRole('toolbar', { name: 'Werkzeuge' });
    expect(await axe(container)).toHaveNoViolations();
  });
});
