import { type PdfItem } from '@gruenerator/contracts';
import { readPdfEdits } from '@gruenerator/contracts/pdf-editor-ydoc';
import { beforeEach, describe, expect, it } from 'vitest';

import { axe, renderWithProviders, screen } from '../../test-utils';

import { addItem } from './pdfMutations';
import { usePdfUiStore } from './pdfUiStore';
import { PropertiesPanel } from './PropertiesPanel';
import { PAGE_ID, seededDoc } from './testFixtures';
import { usePdfEdits } from './usePdfEdits';

import type * as Y from 'yjs';

function Panel({ ydoc }: { ydoc: Y.Doc }) {
  const edits = usePdfEdits(ydoc);
  if (!edits) return null;
  return <PropertiesPanel documentId="d" ydoc={ydoc} edits={edits} readOnly={false} />;
}

const text = (id: string): PdfItem => ({
  type: 'text',
  id,
  pageId: PAGE_ID,
  box: { x: 10, y: 10, w: 100, h: 24 },
  text: 'Hallo',
  fontSize: 14,
  bold: false,
  italic: false,
  underline: false,
  color: '#000000',
});

const items = (doc: Y.Doc) => readPdfEdits(doc)?.edits.items ?? [];

const renderPanelForRedact = (doc: Y.Doc) => renderWithProviders(<Panel ydoc={doc} />);

beforeEach(() => usePdfUiStore.getState().reset());

describe('PropertiesPanel', () => {
  it('explains the empty state', () => {
    renderWithProviders(<Panel ydoc={seededDoc()} />);
    expect(
      screen.getByText(
        'Nichts ausgewählt. Klick ein Element auf der Seite an oder wähl oben ein Werkzeug.'
      )
    ).toBeInTheDocument();
  });

  it('offers only "Löschen" for a redact item', async () => {
    const doc = seededDoc();
    addItem(doc, { type: 'redact', id: 'r', pageId: PAGE_ID, rects: [{ x: 1, y: 1, w: 9, h: 9 }] });
    usePdfUiStore.getState().setSelection(['r']);
    const { user } = renderPanelForRedact(doc);
    expect(screen.queryByRole('button', { name: 'Nach vorn' })).toBeNull();
    await user.click(await screen.findByRole('button', { name: 'Löschen' }));
    expect(items(doc)).toHaveLength(0);
  });

  it('changes bold and brings the item to the front', async () => {
    const doc = seededDoc();
    addItem(doc, text('a'));
    addItem(doc, text('b'));
    usePdfUiStore.getState().setSelection(['a']);
    const { user } = renderWithProviders(<Panel ydoc={doc} />);
    await user.click(await screen.findByRole('button', { name: 'Fett' }));
    expect(items(doc)[0]).toMatchObject({ id: 'a', bold: true });
    await user.click(screen.getByRole('button', { name: 'Nach vorn' }));
    expect(items(doc).map((i) => i.id)).toEqual(['b', 'a']);
    await user.click(screen.getByRole('button', { name: 'Nach hinten' }));
    expect(items(doc).map((i) => i.id)).toEqual(['a', 'b']);
  });

  it('applies the font size on Enter, not per keystroke', async () => {
    const doc = seededDoc();
    addItem(doc, text('a'));
    usePdfUiStore.getState().setSelection(['a']);
    const { user } = renderWithProviders(<Panel ydoc={doc} />);
    const input = await screen.findByRole('spinbutton', { name: 'Schriftgröße' });
    await user.clear(input);
    await user.type(input, '12');
    expect(items(doc)[0]).toMatchObject({ fontSize: 14 });
    await user.keyboard('{Enter}');
    expect(items(doc)[0]).toMatchObject({ fontSize: 12 });
  });

  it('does not offer bold and italic together', async () => {
    const doc = seededDoc();
    addItem(doc, text('a'));
    usePdfUiStore.getState().setSelection(['a']);
    const { user } = renderWithProviders(<Panel ydoc={doc} />);
    await user.click(await screen.findByRole('button', { name: 'Fett' }));
    expect(screen.getByRole('button', { name: 'Kursiv' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Fett' }));
    expect(screen.getByRole('button', { name: 'Kursiv' })).toBeEnabled();
  });

  it('duplicates 10 pt away and deletes', async () => {
    const doc = seededDoc();
    addItem(doc, text('a'));
    usePdfUiStore.getState().setSelection(['a']);
    const { user } = renderWithProviders(<Panel ydoc={doc} />);
    await user.click(await screen.findByRole('button', { name: 'Duplizieren' }));
    expect(items(doc)).toHaveLength(2);
    expect(items(doc)[1]).toMatchObject({ box: { x: 20, y: 20 } });
    await user.click(screen.getByRole('button', { name: 'Löschen' }));
    expect(items(doc)).toHaveLength(1);
  });

  it('sets the width and moves the item from number inputs', async () => {
    const doc = seededDoc();
    addItem(doc, text('a'));
    usePdfUiStore.getState().setSelection(['a']);
    const { user } = renderWithProviders(<Panel ydoc={doc} />);
    const width = await screen.findByRole('spinbutton', { name: 'Breite in Punkt' });
    await user.clear(width);
    await user.type(width, '150{Enter}');
    expect(items(doc)[0]).toMatchObject({ box: { x: 10, y: 10, w: 150, h: 24 } });
    const x = screen.getByRole('spinbutton', { name: 'X in Punkt' });
    await user.clear(x);
    await user.type(x, '40{Enter}');
    expect(items(doc)[0]).toMatchObject({ box: { x: 40, y: 10, w: 150, h: 24 } });
    const height = screen.getByRole('spinbutton', { name: 'Höhe in Punkt' });
    await user.clear(height);
    await user.type(height, '1{Enter}');
    expect(items(doc)[0]).toMatchObject({ box: { h: 6 } });
  });

  it('passes axe with a text item selected', async () => {
    const doc = seededDoc();
    addItem(doc, text('a'));
    usePdfUiStore.getState().setSelection(['a']);
    const { container } = renderWithProviders(<Panel ydoc={doc} />);
    await screen.findByText('Schrift');
    expect(await axe(container)).toHaveNoViolations();
  });
});
