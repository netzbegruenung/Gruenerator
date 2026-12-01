import {
  PDF_CHAT_ORIGIN,
  PDF_YDOC_KEYS,
  readPdfEdits,
  seedPdfYdoc,
} from '@gruenerator/contracts/pdf-editor-ydoc';
import { cleanup, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';

import { applyPdfFieldOps, buildPdfChatMarkdown, PdfChatProvider } from './PdfChatProvider';
import { baseEdits, PAGE_ID } from './testFixtures';
import { createPdfUndoManager } from './usePdfUndo';

import type { PdfEdits } from '@gruenerator/contracts';
import type { PDFDocumentProxy } from 'pdfjs-dist';

const captured = vi.hoisted(() => ({ adapter: null as null | Record<string, unknown> }));
vi.mock('@gruenerator/chat', () => ({
  EditorAssistantProvider: ({
    adapter,
    children,
  }: {
    adapter: Record<string, unknown>;
    children: unknown;
  }) => {
    captured.adapter = adapter;
    return children;
  },
  useChatConfigStore: { getState: () => ({ registerEditorOpsHandler: () => () => {} }) },
  useEditorAssistant: () => ({ status: 'guest' }),
}));

const anchorEdits: PdfEdits = {
  ...baseEdits,
  fields: [
    { ...baseEdits.fields[0]!, id: 'a1', origin: 'anchor', label: 'Vor | Name' },
    { ...baseEdits.fields[0]!, id: 'f2', label: 'Ort' },
  ],
};

function setup() {
  const doc = new Y.Doc();
  seedPdfYdoc(doc, anchorEdits);
  const edits = readPdfEdits(doc)!.edits;
  return { doc, edits };
}

describe('applyPdfFieldOps', () => {
  it('applies a valid op without confirming an anchor, and undo removes it', () => {
    const { doc, edits } = setup();
    const undo = createPdfUndoManager(doc);
    const n = applyPdfFieldOps(doc, edits, [{ op: 'set_field', fieldId: 'a1', value: 'Anna' }]);
    expect(n).toBe(1);
    const state = doc.getMap<Y.Map<unknown>>(PDF_YDOC_KEYS.fieldStates).get('a1')!.toJSON();
    expect(state).toMatchObject({ value: 'Anna', confirmed: false, filledBy: 'gruenerator' });
    undo.undo();
    expect(
      doc.getMap<Y.Map<unknown>>(PDF_YDOC_KEYS.fieldStates).get('a1')?.get('value') ?? ''
    ).toBe('');
    expect(PDF_CHAT_ORIGIN).toBe('pdf-chat');
  });

  it('does not let the chat fill a signature field', () => {
    const doc = new Y.Doc();
    seedPdfYdoc(doc, {
      ...baseEdits,
      fields: [{ ...baseEdits.fields[0]!, id: 'sig', kind: 'signature', label: 'Unterschrift' }],
    });
    const edits = readPdfEdits(doc)!.edits;
    expect(applyPdfFieldOps(doc, edits, [{ op: 'set_field', fieldId: 'sig', value: 'X' }])).toBe(0);
    expect(doc.getMap(PDF_YDOC_KEYS.fieldStates).size).toBe(0);
  });

  it('drops an invented field id and malformed ops', () => {
    const { doc, edits } = setup();
    const n = applyPdfFieldOps(doc, edits, [
      { op: 'set_field', fieldId: 'ghost', value: 'x' },
      { op: 'set_field', fieldId: 'f2' },
      { op: 'delete', fieldId: 'f2', value: 'x' },
      'nope',
    ]);
    expect(n).toBe(0);
    expect(doc.getMap(PDF_YDOC_KEYS.fieldStates).size).toBe(0);
  });
});

describe('buildPdfChatMarkdown', () => {
  it('lists pages in order and ends with the field section', async () => {
    const { edits } = setup();
    const withBlank: PdfEdits = {
      ...edits,
      pages: [
        ...edits.pages,
        { ...edits.pages[0]!, id: PAGE_ID.replace('1', '2'), source: 'blank' },
      ],
      fieldStates: { f2: { value: 'Wien', confirmed: true, filledBy: 'person' } },
    };
    const doc = {
      getPage: vi.fn(async () => ({
        getTextContent: async () => ({ items: [{ str: 'Hallo', hasEOL: false }] }),
      })),
    } as unknown as PDFDocumentProxy;
    const md = await buildPdfChatMarkdown(
      { ...withBlank, pages: [{ ...withBlank.pages[0]!, source: 's1' }, withBlank.pages[1]!] },
      { s1: doc }
    );
    expect(md).toContain('## Seite 1\nHallo');
    expect(md).toContain('## Seite 2\n(leere Seite)');
    const last = md.slice(md.lastIndexOf('## '));
    expect(last.startsWith('## Formularfelder')).toBe(true);
    expect(last).toContain('- a1 | Vor | Name | text | ');
    expect(last).toContain('- f2 | Ort | text | Wien');
  });
});

describe('buildPdfChatMarkdown with redactions', () => {
  it('leaves out the text under a redact rect', async () => {
    const { edits } = setup();
    const withRedact: PdfEdits = {
      ...edits,
      pages: [{ ...edits.pages[0]!, source: 's1' }],
      items: [
        { type: 'redact', id: 'r1', pageId: PAGE_ID, rects: [{ x: 50, y: 100, w: 100, h: 20 }] },
      ],
    };
    // Viewport stub: y flipped around a 842 pt page, like pdf.js' unrotated viewport.
    const viewport = {
      convertToViewportPoint: (x: number, y: number) => [x, 842 - y],
    };
    const doc = {
      getPage: async () => ({
        getViewport: () => viewport,
        getTextContent: async () => ({
          items: [
            {
              str: 'Geheim',
              hasEOL: false,
              transform: [1, 0, 0, 1, 60, 732],
              width: 40,
              height: 10,
            },
            {
              str: 'Offen',
              hasEOL: false,
              transform: [1, 0, 0, 1, 60, 500],
              width: 40,
              height: 10,
            },
          ],
        }),
      }),
    } as unknown as PDFDocumentProxy;
    const md = await buildPdfChatMarkdown(withRedact, { s1: doc });
    expect(md).toContain('Offen');
    expect(md).not.toContain('Geheim');
  });
});

describe('PdfChatProvider adapter', () => {
  it('sends edit_current_pdf and a request context ending in the field section', async () => {
    const { doc, edits } = setup();
    render(
      <PdfChatProvider
        documentId="d1"
        userId="1"
        userName="A"
        documentTitle="Antrag"
        ydoc={doc}
        edits={edits}
        docs={{}}
        readOnly={false}
      >
        {null}
      </PdfChatProvider>
    );
    const adapter = captured.adapter as unknown as {
      surface: string;
      getTools: (e: boolean) => { customEnabledTools: Record<string, boolean> };
      getRequestContext: () => Promise<{ currentDocument: { markdown: string; title: string } }>;
    };
    expect(adapter.surface).toBe('pdf');
    expect(adapter.getTools(true).customEnabledTools.edit_current_pdf).toBe(true);
    cleanup();
    render(
      <PdfChatProvider
        documentId="d1"
        userId="1"
        userName="A"
        documentTitle="Antrag"
        ydoc={doc}
        edits={edits}
        docs={{}}
        readOnly
      >
        {null}
      </PdfChatProvider>
    );
    const readerAdapter = captured.adapter as unknown as typeof adapter;
    expect(readerAdapter.getTools(true).customEnabledTools.edit_current_pdf).toBe(false);
    cleanup();
    render(
      <PdfChatProvider
        documentId="d1"
        userId="1"
        userName="A"
        documentTitle="Antrag"
        ydoc={doc}
        edits={edits}
        docs={{}}
        readOnly={false}
      >
        {null}
      </PdfChatProvider>
    );
    const ctx = await adapter.getRequestContext();
    expect(ctx.currentDocument.title).toBe('Antrag');
    const md = ctx.currentDocument.markdown;
    expect(md.slice(md.lastIndexOf('## '))).toMatch(/^## Formularfelder/);
  });
});
