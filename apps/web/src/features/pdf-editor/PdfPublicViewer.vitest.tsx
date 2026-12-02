import { http, HttpResponse } from 'msw';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { server } from '../../test/msw-server';
import { axe, renderWithProviders, screen, waitFor } from '../../test-utils';

const pdfjs = vi.hoisted(() => {
  const page = { getViewport: () => ({ width: 200, height: 100, rotation: 90 }) };
  const doc = { numPages: 2, getPage: async () => page, destroy: vi.fn(async () => undefined) };
  const getDocument = vi.fn(() => ({
    promise: Promise.resolve(doc),
    destroy: async () => undefined,
  }));
  return { doc, getDocument, loadPdfJs: vi.fn(async () => ({ getDocument })) };
});
vi.mock('../notebook/citation-pdf/pdfDocument', () => ({ loadPdfJs: pdfjs.loadPdfJs }));
vi.mock('./PdfPageView', () => ({
  PdfPageView: ({
    label,
    page,
  }: {
    label: string;
    page: { width: number; height: number; rotation: number };
  }) => (
    <div role="group" aria-label={label}>
      {page.width}x{page.height}@{page.rotation}
    </div>
  ),
}));

import PdfPublicViewer from './PdfPublicViewer';

const ID = '22222222-2222-4222-8222-222222222222';

function renderViewer() {
  return renderWithProviders(
    <Routes>
      <Route path="/pdf/:id" element={<PdfPublicViewer />} />
    </Routes>,
    { route: `/pdf/${ID}` }
  );
}

function serveMeta() {
  server.use(
    http.get('*/api/pdf-documents/public/:id', () => HttpResponse.json({ title: 'Antrag' }))
  );
}

function serveExport(respond: () => Response) {
  server.use(http.get('*/api/pdf-documents/public/:id/export', respond));
}

const pdf = () =>
  HttpResponse.arrayBuffer(new ArrayBuffer(8), { headers: { 'Content-Type': 'application/pdf' } });

describe('PdfPublicViewer', () => {
  beforeEach(() => {
    pdfjs.getDocument.mockClear();
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
  });

  it('renders the pages of the export with the title, a read badge and no editor chrome', async () => {
    serveMeta();
    let hit = '';
    serveExport(() => {
      hit = 'export';
      return pdf();
    });
    const { container } = renderViewer();
    expect(await screen.findByRole('group', { name: 'Seite 1 von 2' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Seite 2 von 2' })).toBeInTheDocument();
    expect(hit).toBe('export');
    // The export's own rotation is baked in: a 90° page is passed on unrotated-sized.
    expect(screen.getAllByText('100x200@90')).toHaveLength(2);
    expect(await screen.findByText('Antrag')).toBeInTheDocument();
    expect(screen.getByText('Lesezugriff')).toBeInTheDocument();
    expect(screen.queryByRole('tab')).toBeNull();
    expect(screen.queryByRole('toolbar', { name: 'Werkzeuge' })).toBeNull();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('downloads the loaded export without a second request', async () => {
    serveMeta();
    let requests = 0;
    serveExport(() => {
      requests += 1;
      return pdf();
    });
    const { user } = renderViewer();
    await user.click(await screen.findByRole('button', { name: 'Herunterladen' }));
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    expect(requests).toBe(1);
  });

  it('zooms in steps', async () => {
    serveMeta();
    serveExport(pdf);
    const { user } = renderViewer();
    await user.click(await screen.findByRole('button', { name: 'Vergrößern' }));
    expect(screen.getByText('125 %')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Verkleinern' }));
    expect(screen.getByText('100 %')).toBeInTheDocument();
  });

  it('answers 404 with the not-public message', async () => {
    server.use(
      http.get('*/api/pdf-documents/public/:id', () => new HttpResponse(null, { status: 404 })),
      http.get(
        '*/api/pdf-documents/public/:id/export',
        () => new HttpResponse(null, { status: 404 })
      )
    );
    renderViewer();
    expect(
      await screen.findByText('Dieses PDF ist nicht öffentlich oder wurde gelöscht.')
    ).toBeInTheDocument();
  });

  it('shows the busy message with a retry that loads the export', async () => {
    serveMeta();
    let busy = true;
    serveExport(() => (busy ? HttpResponse.json({ error: 'busy' }, { status: 503 }) : pdf()));
    const { user } = renderViewer();
    expect(
      await screen.findByText(
        'Gerade werden viele PDFs erstellt. Bitte versuch es in ein paar Sekunden noch einmal.'
      )
    ).toBeInTheDocument();
    busy = false;
    await user.click(screen.getByRole('button', { name: 'Erneut versuchen' }));
    expect(await screen.findByRole('group', { name: 'Seite 1 von 2' })).toBeInTheDocument();
  });

  it('names the redaction limit from the 422 body', async () => {
    serveMeta();
    serveExport(() =>
      HttpResponse.json({ error: 'too_many_redacted_pages', limit: 200 }, { status: 422 })
    );
    renderViewer();
    await waitFor(() =>
      expect(
        screen.getByText('Zu viele geschwärzte Seiten: höchstens 200 pro Download.')
      ).toBeInTheDocument()
    );
  });
});
