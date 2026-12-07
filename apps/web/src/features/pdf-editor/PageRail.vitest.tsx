import { PDF_YDOC_KEYS } from '@gruenerator/contracts/pdf-editor-ydoc';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { server } from '../../test/msw-server';
import { axe, renderWithProviders as render, screen, userEvent, waitFor } from '../../test-utils';

import { PageRail } from './PageRail';
import { appendPages } from './pdfMutations';
import { PAGE_ID, seededDoc } from './testFixtures';

const toast = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock('sonner', () => ({ toast }));
vi.mock('./PdfPageView', () => ({
  PdfPageView: () => null,
  displaySize: () => ({ width: 595, height: 842 }),
}));

const ID2 = '00000000-0000-4000-8000-000000000002';
const ids = (doc: ReturnType<typeof seededDoc>) =>
  (doc.getArray(PDF_YDOC_KEYS.pages).toJSON() as { id: string }[]).map((p) => p.id);

function setup(readOnly = false, two = true) {
  const ydoc = seededDoc();
  if (two)
    appendPages(ydoc, [
      { id: ID2, source: 'blank', index: 0, rotation: 0, width: 595, height: 842 },
    ]);
  const pages = ydoc.getArray(PDF_YDOC_KEYS.pages).toJSON() as never[];
  const view = render(
    <PageRail pages={pages} docs={{}} documentId="doc1" ydoc={ydoc} readOnly={readOnly} />
  );
  return { ydoc, ...view };
}

beforeEach(() => toast.error.mockReset());

describe('PageRail', () => {
  it('disables delete on the only page with an explanation', () => {
    setup(false, false);
    const btn = screen.getByRole('button', { name: 'Seite löschen' });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute('title', 'Ein PDF braucht mindestens eine Seite.');
  });

  it('Alt+ArrowDown on page 1 swaps pages 1 and 2', async () => {
    const { ydoc } = setup();
    screen.getByRole('button', { name: 'Zu Seite 1' }).focus();
    await userEvent.keyboard('{Alt>}{ArrowDown}{/Alt}');
    expect(ids(ydoc)).toEqual([ID2, PAGE_ID]);
  });

  // WCAG 2.5.7: Umsortieren geht auch ohne Ziehen und ohne Tastatur.
  it('"Nach unten" on page 1 swaps pages 1 and 2 with a single click', async () => {
    const { ydoc } = setup();
    const [down] = screen.getAllByRole('button', { name: 'Nach unten' });
    await userEvent.click(down!);
    expect(ids(ydoc)).toEqual([ID2, PAGE_ID]);
  });

  it('disables "Nach oben" on the first and "Nach unten" on the last page', () => {
    setup();
    expect(screen.getAllByRole('button', { name: 'Nach oben' })[0]).toBeDisabled();
    expect(screen.getAllByRole('button', { name: 'Nach unten' })[1]).toBeDisabled();
  });

  it('disables everything while read-only', () => {
    setup(true);
    for (const name of [
      'Nach oben',
      'Nach unten',
      'Drehen',
      'Seite danach einfügen',
      'Seite löschen',
    ]) {
      for (const b of screen.getAllByRole('button', { name })) expect(b).toBeDisabled();
    }
    expect(screen.getByRole('button', { name: /PDF anhängen/ })).toBeDisabled();
  });

  it('appends the pages of an uploaded PDF', async () => {
    server.use(
      http.post('*/api/pdf-documents/doc1/sources', () =>
        HttpResponse.json(
          {
            source: { id: 's2' },
            pages: [
              {
                id: '00000000-0000-4000-8000-000000000003',
                source: 's2',
                index: 0,
                rotation: 0,
                width: 100,
                height: 100,
              },
            ],
          },
          { status: 201 }
        )
      )
    );
    const { ydoc } = setup();
    const file = new File(['%PDF'], 'a.pdf', { type: 'application/pdf' });
    await userEvent.upload(screen.getByTestId('pdf-append-input'), file);
    await waitFor(() => expect(ids(ydoc)).toHaveLength(3));
  });

  it('toasts the server sentence on 409 and a fallback otherwise', async () => {
    server.use(
      http.post('*/api/pdf-documents/doc1/sources', () =>
        HttpResponse.json({ error: 'Ein PDF kann höchstens 10 Quellen haben.' }, { status: 409 })
      )
    );
    const { ydoc } = setup();
    const file = new File(['%PDF'], 'a.pdf', { type: 'application/pdf' });
    await userEvent.upload(screen.getByTestId('pdf-append-input'), file);
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith('Ein PDF kann höchstens 10 Quellen haben.')
    );
    expect(ids(ydoc)).toHaveLength(2);

    server.use(
      http.post('*/api/pdf-documents/doc1/sources', () => new HttpResponse(null, { status: 500 }))
    );
    await userEvent.upload(screen.getByTestId('pdf-append-input'), file);
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith('Das PDF konnte nicht angehängt werden.')
    );
  });

  it('has no axe violations', async () => {
    const { container } = setup();
    expect(await axe(container)).toHaveNoViolations();
  });
});
