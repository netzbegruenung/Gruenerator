import { PDF_YDOC_KEYS } from '@gruenerator/contracts/pdf-editor-ydoc';
import { Announcer } from '@gruenerator/ui';
import { http, HttpResponse } from 'msw';
import { useEffect, useState } from 'react';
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

/** Re-renders from the Y.Doc like PdfEditorPage, so deletions reach the rail. */
function LiveRail({ ydoc }: { ydoc: ReturnType<typeof seededDoc> }) {
  const arr = ydoc.getArray(PDF_YDOC_KEYS.pages);
  const [pages, setPages] = useState(() => arr.toJSON() as never[]);
  useEffect(() => {
    const update = () => setPages(arr.toJSON() as never[]);
    arr.observeDeep(update);
    return () => arr.unobserveDeep(update);
  }, [arr]);
  return (
    <>
      <Announcer />
      <PageRail pages={pages} docs={{}} documentId="doc1" ydoc={ydoc} readOnly={false} />
      {pages.map((p: { id: string }, i) => (
        <div key={p.id} id={`pdfe-page-${p.id}`} tabIndex={-1} aria-label={`Seite ${i + 1}`} />
      ))}
    </>
  );
}

function setupLive() {
  const ydoc = seededDoc();
  appendPages(ydoc, [{ id: ID2, source: 'blank', index: 0, rotation: 0, width: 595, height: 842 }]);
  render(<LiveRail ydoc={ydoc} />);
  return ydoc;
}

const polite = () => document.querySelector('[data-announcer="polite"]')?.textContent ?? '';

beforeEach(() => toast.error.mockReset());

describe('PageRail', () => {
  it('closes the phone overlay with its button and with Escape', async () => {
    const onClose = vi.fn();
    const ydoc = seededDoc();
    const pages = ydoc.getArray(PDF_YDOC_KEYS.pages).toJSON() as never[];
    render(
      <PageRail
        pages={pages}
        docs={{}}
        documentId="d"
        ydoc={ydoc}
        readOnly={false}
        open
        onClose={onClose}
      />
    );
    await userEvent.click(screen.getByRole('button', { name: 'Seiten schließen' }));
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(2);
  });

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

  it('"Zu Seite n" moves focus to that page, not only the scroll position', async () => {
    setupLive();
    Element.prototype.scrollIntoView = vi.fn();
    await userEvent.click(screen.getByRole('button', { name: 'Zu Seite 2' }));
    expect(document.activeElement).toBe(document.getElementById(`pdfe-page-${ID2}`));
  });

  it('keeps focus in the rail after deleting a page', async () => {
    setupLive();
    const [first] = screen.getAllByRole('button', { name: 'Seite löschen' });
    await userEvent.click(first!);
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Zu Seite 1' }))
    );
  });

  it('announces move, rotate, insert and delete', async () => {
    setupLive();
    await userEvent.click(screen.getAllByRole('button', { name: 'Nach unten' })[0]!);
    await waitFor(() => expect(polite()).toBe('Seite 1 verschoben, jetzt Seite 2 von 2.'));

    await userEvent.click(screen.getAllByRole('button', { name: 'Drehen' })[0]!);
    await waitFor(() => expect(polite()).toBe('Seite 1 gedreht.'));

    await userEvent.click(screen.getAllByRole('button', { name: 'Seite danach einfügen' })[1]!);
    await waitFor(() => expect(polite()).toBe('Leere Seite nach Seite 2 eingefügt, 3 Seiten.'));

    await userEvent.click(screen.getAllByRole('button', { name: 'Seite löschen' })[2]!);
    await waitFor(() => expect(polite()).toBe('Seite 3 gelöscht. Noch 2 Seiten.'));
  });
});
