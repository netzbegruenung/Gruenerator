import { type PdfItem } from '@gruenerator/contracts';
import { readPdfEdits } from '@gruenerator/contracts/pdf-editor-ydoc';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const toast = vi.hoisted(() => ({ info: vi.fn() }));
vi.mock('sonner', () => ({ toast }));

import { act, axe, renderWithProviders, screen, waitFor } from '../../test-utils';

import { OverlayLayer } from './OverlayLayer';
import { type PdfPageInfo } from './pageLayers';
import { usePdfItemUiStore } from './pdfItemUiStore';
import { addItem } from './pdfMutations';
import { usePdfRemoteStore } from './pdfRemoteStore';
import { usePdfUiStore } from './pdfUiStore';
import { PAGE_ID, seededDoc } from './testFixtures';
import { resetRedactNotice } from './tools/redactTool';
import { usePdfEdits } from './usePdfEdits';

import type * as Y from 'yjs';

const page: PdfPageInfo = {
  pageId: PAGE_ID,
  index: 0,
  width: 595,
  height: 842,
  rotation: 0,
  scale: 1,
};

function Harness({ ydoc, readOnly = false }: { ydoc: Y.Doc; readOnly?: boolean }) {
  const edits = usePdfEdits(ydoc);
  if (!edits) return null;
  return (
    <div className="pdfe-page" style={{ width: 595, height: 842 }}>
      <OverlayLayer page={page} ctx={{ ydoc, edits, readOnly }} />
    </div>
  );
}

function renderLayer(ydoc: Y.Doc, readOnly = false) {
  return renderWithProviders(
    <Routes>
      <Route path="/pdf/:id" element={<Harness ydoc={ydoc} readOnly={readOnly} />} />
    </Routes>,
    { route: '/pdf/22222222-2222-4222-8222-222222222222' }
  );
}

const textItem = (id: string, x = 50): PdfItem => ({
  type: 'text',
  id,
  pageId: PAGE_ID,
  box: { x, y: 60, w: 100, h: 24 },
  text: 'Hallo',
  fontSize: 14,
  bold: false,
  italic: false,
  underline: false,
  color: '#000000',
});

const items = (doc: Y.Doc) => readPdfEdits(doc)?.edits.items ?? [];

beforeEach(() => {
  toast.info.mockReset();
  resetRedactNotice();
  usePdfUiStore.getState().reset();
  usePdfItemUiStore.setState({ editingId: null, shapeKind: 'rect' });
  usePdfRemoteStore.getState().setRemote([]);
});

describe('OverlayLayer redact', () => {
  it('creates redact rects with the tool and shows the notice exactly once', async () => {
    const doc = seededDoc();
    usePdfUiStore.getState().setTool('redact');
    const { user } = renderLayer(doc);
    const surface = await screen.findByTestId('pdfe-tool-redact');
    await user.click(surface);
    await user.click(surface);
    const redacts = items(doc).filter((i) => i.type === 'redact');
    expect(redacts).toHaveLength(2);
    expect(redacts[0]).toMatchObject({ rects: [{ w: 120, h: 24 }] });
    expect(toast.info).toHaveBeenCalledTimes(1);
    expect(toast.info.mock.calls[0][0]).toContain('Geschwärzte Seiten werden beim Herunterladen');
  });

  it('falls back to the default box for a drag that is thin in one direction', async () => {
    const doc = seededDoc();
    usePdfUiStore.getState().setTool('redact');
    const { user } = renderLayer(doc);
    const surface = await screen.findByTestId('pdfe-tool-redact');
    await user.pointer([
      { keys: '[MouseLeft>]', target: surface, coords: { clientX: 10, clientY: 40 } },
      { coords: { clientX: 130, clientY: 40 } },
      { keys: '[/MouseLeft]' },
    ]);
    const [redact] = items(doc);
    expect(redact).toMatchObject({ type: 'redact', rects: [{ w: 120, h: 24 }] });
  });

  it('places a default box at the page centre with Enter', async () => {
    const doc = seededDoc();
    usePdfUiStore.getState().setTool('redact');
    const { user } = renderLayer(doc);
    (await screen.findByTestId('pdfe-tool-redact')).focus();
    await user.keyboard('{Enter}');
    expect(items(doc)[0]).toMatchObject({
      type: 'redact',
      rects: [{ x: (595 - 120) / 2, y: (842 - 24) / 2, w: 120, h: 24 }],
    });
  });

  it('draws a redact item as a solid black box', async () => {
    const doc = seededDoc();
    addItem(doc, {
      type: 'redact',
      id: 'r',
      pageId: PAGE_ID,
      rects: [{ x: 5, y: 5, w: 50, h: 10 }],
    });
    renderLayer(doc);
    expect(
      await screen.findByRole('button', { name: 'Schwärzung auf Seite 1' })
    ).toBeInTheDocument();
    expect(document.querySelector('rect[fill="#000000"]')).not.toBeNull();
  });
});

describe('OverlayLayer', () => {
  it('creates a text item with the text tool and typed text', async () => {
    const doc = seededDoc();
    usePdfUiStore.getState().setTool('text');
    const { user } = renderLayer(doc);
    await user.click(await screen.findByTestId('pdfe-tool-text'));
    const box = await screen.findByRole('textbox');
    await user.type(box, 'Hallo');
    const [item] = items(doc);
    expect(item).toMatchObject({ type: 'text', text: 'Hallo', pageId: PAGE_ID });
    expect(usePdfUiStore.getState().tool).toBe('select');
  });

  it('places a text box at the page centre with Enter', async () => {
    const doc = seededDoc();
    usePdfUiStore.getState().setTool('text');
    const { user } = renderLayer(doc);
    (await screen.findByTestId('pdfe-tool-text')).focus();
    await user.keyboard('{Enter}');
    expect(items(doc)[0]).toMatchObject({
      type: 'text',
      box: { x: (595 - 160) / 2, w: 160 },
    });
    expect(await screen.findByRole('textbox')).toBeInTheDocument();
  });

  it('opens the file dialog for an image with Enter', async () => {
    const doc = seededDoc();
    usePdfUiStore.getState().setTool('image');
    const { user } = renderLayer(doc);
    const input = await screen.findByLabelText('Bilddatei wählen');
    const click = vi.spyOn(input as HTMLInputElement, 'click');
    (await screen.findByTestId('pdfe-tool-image')).focus();
    await user.keyboard('{Enter}');
    expect(click).toHaveBeenCalledTimes(1);
  });

  it('caps the text editor at 5000 characters and says so', async () => {
    const doc = seededDoc();
    usePdfUiStore.getState().setTool('text');
    const { user } = renderLayer(doc);
    await user.click(await screen.findByTestId('pdfe-tool-text'));
    const box = await screen.findByRole('textbox');
    expect(box).toHaveAttribute('maxlength', '5000');
    await user.click(box);
    await user.paste('a'.repeat(5000));
    expect(await screen.findByRole('status')).toHaveTextContent('Höchstens 5000 Zeichen.');
    expect(items(doc)[0]).toMatchObject({ type: 'text' });
  });

  it('drops a text item that is left empty', async () => {
    const doc = seededDoc();
    usePdfUiStore.getState().setTool('text');
    const { user } = renderLayer(doc);
    await user.click(await screen.findByTestId('pdfe-tool-text'));
    await screen.findByRole('textbox');
    await user.tab();
    expect(items(doc)).toHaveLength(0);
  });

  it('moves the selected item with the arrow keys and deletes it', async () => {
    const doc = seededDoc();
    addItem(doc, textItem('a'));
    const { user } = renderLayer(doc);
    const button = await screen.findByRole('button', { name: 'Text auf Seite 1' });
    await user.tab();
    expect(button).toHaveFocus();
    expect(usePdfUiStore.getState().selection).toEqual(['a']);
    await user.keyboard('{ArrowRight}');
    expect(items(doc)[0]).toMatchObject({ box: { x: 51 } });
    await user.keyboard('{Shift>}{ArrowRight}{/Shift}');
    expect(items(doc)[0]).toMatchObject({ box: { x: 61 } });
    await user.keyboard('{Delete}');
    expect(items(doc)).toHaveLength(0);
  });

  it('writes a drag as one transaction', async () => {
    const doc = seededDoc();
    addItem(doc, textItem('a'));
    let updates = 0;
    const { user } = renderLayer(doc);
    const button = await screen.findByRole('button', { name: 'Text auf Seite 1' });
    doc.on('update', () => updates++);
    await user.pointer([
      { keys: '[MouseLeft>]', target: button, coords: { clientX: 10, clientY: 10 } },
      { coords: { clientX: 20, clientY: 15 } },
      { coords: { clientX: 30, clientY: 20 } },
      { coords: { clientX: 40, clientY: 30 } },
      { keys: '[/MouseLeft]' },
    ]);
    expect(updates).toBe(1);
    expect(items(doc)[0]).toMatchObject({ box: { x: 80, y: 80 } });
  });

  it('draws an ink item as one item', async () => {
    const doc = seededDoc();
    usePdfUiStore.getState().setTool('ink');
    const { user } = renderLayer(doc);
    const surface = await screen.findByTestId('pdfe-tool-ink');
    await user.pointer([
      { keys: '[MouseLeft>]', target: surface, coords: { clientX: 5, clientY: 5 } },
      { coords: { clientX: 25, clientY: 25 } },
      { keys: '[/MouseLeft]' },
    ]);
    const [item] = items(doc);
    expect(item.type).toBe('ink');
    expect(item.type === 'ink' && item.paths[0].length).toBeGreaterThanOrEqual(4);
  });

  it('draws a shape by dragging', async () => {
    const doc = seededDoc();
    usePdfUiStore.getState().setTool('shape');
    const { user } = renderLayer(doc);
    const surface = await screen.findByTestId('pdfe-tool-shape');
    await user.pointer([
      { keys: '[MouseLeft>]', target: surface, coords: { clientX: 10, clientY: 10 } },
      { coords: { clientX: 110, clientY: 70 } },
      { keys: '[/MouseLeft]' },
    ]);
    expect(items(doc)[0]).toMatchObject({
      type: 'shape',
      shape: 'rect',
      box: { x: 10, y: 10, w: 100, h: 60 },
    });
  });

  it('frames an item that another person has selected', async () => {
    const doc = seededDoc();
    addItem(doc, textItem('a'));
    usePdfRemoteStore.getState().setRemote([
      {
        clientId: 2,
        name: 'Eva',
        color: '#ff0000',
        selection: ['a'],
        fieldId: null,
        commentsVersion: 0,
      },
    ]);
    const { container } = renderLayer(doc);
    await screen.findByRole('button', { name: 'Text auf Seite 1' });
    expect(container.querySelector('.pdfe-remote-frame')).toHaveStyle({ borderColor: '#ff0000' });
  });

  it('gives every item a button with its kind and page, and passes axe', async () => {
    const doc = seededDoc();
    addItem(doc, textItem('a'));
    addItem(doc, {
      type: 'shape',
      id: 'b',
      pageId: PAGE_ID,
      box: { x: 10, y: 10, w: 40, h: 40 },
      shape: 'ellipse',
      stroke: '#005437',
      fill: null,
      width: 2,
    });
    const { container } = renderLayer(doc);
    expect(await screen.findByRole('button', { name: 'Text auf Seite 1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Form auf Seite 1' })).toBeInTheDocument();
    await act(async () => undefined);
    await waitFor(async () => expect(await axe(container)).toHaveNoViolations());
  });

  it('does not move items for read access', async () => {
    const doc = seededDoc();
    addItem(doc, textItem('a'));
    const { user } = renderLayer(doc, true);
    await screen.findByRole('button', { name: 'Text auf Seite 1' });
    await user.tab();
    await user.keyboard('{ArrowRight}{Delete}');
    expect(items(doc)[0]).toMatchObject({ box: { x: 50 } });
  });
});
