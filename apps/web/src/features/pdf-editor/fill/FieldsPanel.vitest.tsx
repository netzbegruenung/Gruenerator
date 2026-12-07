import { type PdfEdits, type PdfFieldDef } from '@gruenerator/contracts';
import { PDF_YDOC_KEYS, seedPdfYdoc } from '@gruenerator/contracts/pdf-editor-ydoc';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';

import { act, axe, renderWithProviders, screen, waitFor, within } from '../../../test-utils';
import { baseEdits, PAGE_ID } from '../testFixtures';
import { usePdfEdits } from '../usePdfEdits';

import { FieldsPanel } from './FieldsPanel';
import { useFillStore } from './fillStore';

const field = (id: string, over: Partial<PdfFieldDef> = {}): PdfFieldDef => ({
  id,
  origin: 'acroform',
  name: id,
  label: `Feld ${id}`,
  kind: 'text',
  options: [],
  pageId: PAGE_ID,
  box: { x: 10, y: 10, w: 100, h: 20 },
  ...over,
});

function docWith(fields: PdfFieldDef[]): Y.Doc {
  const doc = new Y.Doc();
  const edits: PdfEdits = { ...baseEdits, fields, fieldStates: {} };
  seedPdfYdoc(doc, edits);
  return doc;
}

function Harness({ ydoc }: { ydoc: Y.Doc }) {
  const edits = usePdfEdits(ydoc);
  if (!edits) return null;
  return <FieldsPanel documentId="d1" ydoc={ydoc} edits={edits} readOnly={false} />;
}

const boxOf = (doc: Y.Doc, id: string) =>
  doc
    .getArray<Y.Map<unknown>>(PDF_YDOC_KEYS.fields)
    .toArray()
    .find((f) => f.get('id') === id)
    ?.get('box');

const stateOf = (doc: Y.Doc, id: string) =>
  doc.getMap<Y.Map<unknown>>(PDF_YDOC_KEYS.fieldStates).get(id)?.toJSON();

describe('FieldsPanel', () => {
  beforeEach(() => useFillStore.getState().reset());
  afterEach(() => vi.useRealTimers());

  it('keeps a typed field in "Noch ausfüllen" until it loses focus', async () => {
    const doc = docWith([field('a')]);
    const { user } = renderWithProviders(<Harness ydoc={doc} />);
    expect(await screen.findByText('Noch ausfüllen · 1')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Feld a'), 'Anna');
    expect(screen.getByText('Noch ausfüllen · 1')).toBeInTheDocument();
    expect(screen.getByText('0 von 1 Feldern fertig')).toBeInTheDocument();
    await act(async () => screen.getByLabelText('Feld a').blur());
    await waitFor(() => expect(screen.getByText('Fertig · 1')).toBeInTheDocument());
    expect(screen.getByText('1 von 1 Feldern fertig')).toBeInTheDocument();
  });

  it('confirms all positions at once', async () => {
    const doc = docWith([
      field('a', { origin: 'anchor' }),
      field('b', { origin: 'anchor', box: { x: 10, y: 50, w: 100, h: 20 } }),
    ]);
    const { user } = renderWithProviders(<Harness ydoc={doc} />);
    await user.click(await screen.findByRole('button', { name: 'Alle 2 Positionen bestätigen' }));
    expect(stateOf(doc, 'a')?.['confirmed']).toBe(true);
    expect(stateOf(doc, 'b')?.['confirmed']).toBe(true);
  });

  it('"Heute" writes the local date as dd.MM.yyyy', async () => {
    const doc = docWith([field('d', { kind: 'date', label: 'Datum' })]);
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-12-01T12:00:00'));
    const { user } = renderWithProviders(<Harness ydoc={doc} />);
    await user.click(await screen.findByRole('button', { name: 'Heute' }));
    expect(stateOf(doc, 'd')?.['value']).toBe('01.12.2026');
  });

  // WCAG 2.5.7: Lage und Größe eines gesetzten Felds gehen auch ohne Ziehen.
  it('sets position and size of a placed field by typing', async () => {
    const doc = docWith([field('a'), field('b', { origin: 'anchor' })]);
    const { user } = renderWithProviders(<Harness ydoc={doc} />);
    const item = (await screen.findByLabelText('Feld b')).closest('li');
    if (!item) throw new Error('Listeneintrag fehlt');
    const acroItem = screen.getByLabelText('Feld a').closest('li');
    if (!acroItem) throw new Error('Listeneintrag fehlt');
    expect(within(acroItem).queryByText('Position und Größe')).toBeNull();

    await user.click(within(item).getByText('Position und Größe'));
    const width = within(item).getByRole('spinbutton', { name: 'Breite in Punkt' });
    await user.clear(width);
    await user.type(width, '150{Enter}');
    const x = within(item).getByRole('spinbutton', { name: 'X in Punkt' });
    await user.clear(x);
    await user.type(x, '40{Enter}');

    expect(boxOf(doc, 'b')).toEqual({ x: 40, y: 10, w: 150, h: 20 });
    // Getippte Werte bestätigen die Lage nicht: der Eintrag bleibt, wo er ist, samt Fokus.
    expect(stateOf(doc, 'b')?.['confirmed']).not.toBe(true);
    expect(x).toHaveFocus();
  });

  it('has no axe violations', async () => {
    const doc = docWith([field('a'), field('b', { origin: 'anchor' })]);
    const { container } = renderWithProviders(<Harness ydoc={doc} />);
    await screen.findByText('Position prüfen · 1');
    expect(await axe(container)).toHaveNoViolations();
  });
});
