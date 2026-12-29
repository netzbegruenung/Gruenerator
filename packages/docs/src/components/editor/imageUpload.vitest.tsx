// @vitest-environment jsdom
import { type BlockNoteEditor as BlockNoteEditorCore } from '@blocknote/core';
import { FilePanelExtension } from '@blocknote/core/extensions';
import { useImagePickerStore } from '@gruenerator/shared/media-library/ui/imagePickerStore';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';

import { DocsProvider, type DocsAdapter } from '../../context/DocsContext';
import { setSuggestionMode } from '../../lib/suggestionMode';

import { BlockNoteEditor, type BlockNoteEditorProps } from './BlockNoteEditor';

const toast = vi.hoisted(() =>
  Object.assign(vi.fn(), { error: vi.fn(), info: vi.fn(), loading: vi.fn(), dismiss: vi.fn() })
);
vi.mock('sonner', () => ({ toast }));

const HINT = 'Wer die Adresse dieses Bildes kennt, kann es ohne Anmeldung ansehen.';

beforeAll(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  })) as never;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as never;
});

afterEach(() => {
  cleanup();
  useImagePickerStore.getState().close();
  vi.clearAllMocks();
});

function fakeProvider() {
  let local: Record<string, unknown> = { user: { id: 'u', name: 'Test', color: '#ff0000' } };
  const states = new Map([[1, local]]);
  return {
    awareness: {
      clientID: 1,
      getStates: () => states,
      getLocalState: () => local,
      setLocalState: () => {},
      setLocalStateField: (k: string, v: unknown) => {
        local = { ...local, [k]: v };
      },
      on: () => {},
      off: () => {},
    },
    on: () => {},
    off: () => {},
  } as never;
}

const adapter = {
  getApiBaseUrl: () => '/api',
  fetch: vi.fn(),
  navigateToDocument: vi.fn(),
} as unknown as DocsAdapter;

/* eslint-disable @typescript-eslint/no-explicit-any */
type AnyEditor = BlockNoteEditorCore<any, any, any>;

async function open(props: Partial<BlockNoteEditorProps> = {}) {
  const ydoc = new Y.Doc();
  let editor: AnyEditor | null = null;
  render(
    <DocsProvider adapter={adapter}>
      <BlockNoteEditor
        documentId="d1"
        ydoc={ydoc}
        provider={fakeProvider()}
        showComments={false}
        showDictationButton={false}
        onEditorReady={(e) => (editor = e)}
        {...props}
      />
    </DocsProvider>
  );
  await waitFor(() => expect(editor).not.toBeNull());
  return { editor: editor as unknown as AnyEditor, ydoc };
}

const png = () => new File(['x'], 'IMG_2041.png', { type: 'image/png' });

const images = (editor: AnyEditor) => editor.document.filter((b) => b.type === 'image');
const inDoc = (ydoc: Y.Doc) => ydoc.getXmlFragment('document-store').toString();

function transfer(...files: File[]) {
  return {
    types: ['Files'],
    items: files.map((file) => ({ type: file.type, getAsFile: () => file })),
    files,
    getData: () => '',
  };
}

function paste(editor: AnyEditor, ...files: File[]) {
  const event = new Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', { value: transfer(...files) });
  editor.prosemirrorView!.dom.dispatchEvent(event);
}

function drop(editor: AnyEditor, ...files: File[]) {
  const view = editor.prosemirrorView!;
  // jsdom has no layout: say where the pointer is.
  view.posAtCoords = () => ({ pos: 3, inside: -1, affinity: 0 });
  const event = new MouseEvent('drop', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'dataTransfer', { value: transfer(...files) });
  view.dom.dispatchEvent(event);
}

async function openFilePanel(editor: AnyEditor) {
  editor.replaceBlocks(editor.document, [{ type: 'image' }]);
  const blockId = editor.document[0]!.id;
  // The panel closes on any editor change, so let the insert settle first.
  // Without layout the popover counts as hidden and has no accessible names: query by text.
  await new Promise((resolve) => setTimeout(resolve, 50));
  editor.getExtension(FilePanelExtension)!.showMenu(blockId);
  await screen.findByText('Einbetten');
  return blockId;
}

const tabs = () => [...document.querySelectorAll('[role="tab"]')].map((tab) => tab.textContent);

const ok = () => vi.fn(async () => ({ url: '/api/share/t/preview' }));

describe('images in docs', () => {
  it.each([
    ['Einfügen', paste],
    ['Hineinziehen', drop],
  ])('%s lädt hoch und lässt den Alt-Text leer, nicht den Dateinamen', async (_, add) => {
    const uploadImage = ok();
    const { editor } = await open({ uploadImage });
    add(editor, png());
    await waitFor(() =>
      expect(images(editor)[0]?.props).toMatchObject({ url: '/api/share/t/preview', name: '' })
    );
    expect(uploadImage).toHaveBeenCalledTimes(1);
  });

  it('die Dateiauswahl lädt hoch und lässt den Alt-Text leer', async () => {
    const uploadImage = ok();
    const { editor } = await open({ uploadImage });
    await openFilePanel(editor);
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    fireEvent.change(input, { target: { files: [png()] } });
    await waitFor(() =>
      expect(images(editor)[0]?.props).toMatchObject({ url: '/api/share/t/preview', name: '' })
    );
  });

  it.each([
    ['Einfügen', paste],
    ['Hineinziehen', drop],
  ])('gescheiterter Upload (%s): Meldung, kein Bildblock im Y.Doc', async (_, add) => {
    const uploadImage = vi.fn(async (): Promise<{ url: string }> => {
      throw new Error('Network Error');
    });
    const { editor, ydoc } = await open({ uploadImage });
    add(editor, png());
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    await waitFor(() => expect(inDoc(ydoc)).not.toContain('<image'));
    expect(images(editor)).toHaveLength(0);
  });

  it('nach einem gescheiterten Upload bleibt die Dateiauswahl offen, ohne Dateiname im Block', async () => {
    const uploadImage = vi.fn(async (): Promise<{ url: string }> => {
      throw new Error('Network Error');
    });
    const { editor, ydoc } = await open({ uploadImage });
    const blockId = await openFilePanel(editor);
    fireEvent.change(document.querySelector('input[type="file"]')!, {
      target: { files: [png()] },
    });
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(editor.getExtension(FilePanelExtension)!.store.state).toBe(blockId);
    expect(images(editor)[0]?.props).toMatchObject({ url: '', name: '' });
    expect(inDoc(ydoc)).not.toContain('IMG_2041');
  });

  it('eine andere Datei als ein Bild wird nicht hochgeladen und ändert das Dokument nicht', async () => {
    const uploadImage = ok();
    const { editor, ydoc } = await open({ uploadImage });
    const before = inDoc(ydoc);
    paste(editor, new File(['x'], 'a.pdf', { type: 'application/pdf' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(uploadImage).not.toHaveBeenCalled();
    expect(inDoc(ydoc)).toBe(before);
  });

  it('ohne uploadImage (Gast) gibt es kein Hochladen und keine Auswahl', async () => {
    const { editor } = await open({ imageSources: ['mediathek'] });
    expect(editor.uploadFile).toBeUndefined();
    await openFilePanel(editor);
    expect(tabs()).toEqual(['Einbetten']);
    expect(document.querySelector('input[type="file"]')).toBeNull();
  });

  async function openPicker(editor: AnyEditor) {
    await openFilePanel(editor);
    fireEvent.click(screen.getByText('Mediathek'));
    fireEvent.click(await screen.findByText('Bild auswählen'));
    return useImagePickerStore.getState().request!;
  }

  it('Unsplash-Auswahl trägt credit ein', async () => {
    const { editor } = await open({ uploadImage: ok(), imageSources: ['mediathek', 'unsplash'] });
    const request = await openPicker(editor);
    expect(request.sources).toEqual(['mediathek', 'unsplash']);
    request.onPick({
      url: 'https://images.unsplash.com/photo-1',
      credit: 'Foto: Ada Lens / Unsplash',
      alt: '',
    });
    expect(images(editor)[0]?.props).toMatchObject({
      url: 'https://images.unsplash.com/photo-1',
      credit: 'Foto: Ada Lens / Unsplash',
    });
  });

  it('Unsplash fehlt, wenn imageSources nur die Mediathek nennt', async () => {
    const { editor } = await open({ uploadImage: ok(), imageSources: ['mediathek'] });
    const request = await openPicker(editor);
    expect(request.sources).toEqual(['mediathek']);
  });

  it('die Mediathek-Auswahl speichert die öffentliche Vorschau-Adresse', async () => {
    const { editor } = await open({ uploadImage: ok(), imageSources: ['mediathek'] });
    const request = await openPicker(editor);
    request.onPick({ url: '/api/share/abc/download', credit: '', alt: 'Baum' });
    expect(images(editor)[0]?.props).toMatchObject({
      url: '/api/share/abc/preview',
      name: 'Baum',
      credit: '',
    });
  });

  it('der Datenschutzhinweis kommt je Dokument nur einmal', async () => {
    const { editor } = await open({ uploadImage: ok() });
    paste(editor, png());
    await waitFor(() => expect(toast.info).toHaveBeenCalledWith(HINT, expect.anything()));
    paste(editor, png());
    await waitFor(() => expect(images(editor).filter((b) => b.props.url)).toHaveLength(2));
    expect(toast.info).toHaveBeenCalledTimes(1);
  });

  describe('während des Hochladens', () => {
    /** An upload that is answered by hand. */
    function slow() {
      const pending: { resolve: (url: string) => void; reject: () => void }[] = [];
      const uploadImage = vi.fn(
        () =>
          new Promise<{ url: string }>((resolve, reject) => {
            pending.push({
              resolve: (url) => resolve({ url }),
              reject: () => reject(new Error('Network Error')),
            });
          })
      );
      const next = async (index = 0) => {
        await waitFor(() => expect(pending.length).toBeGreaterThan(index));
        return pending[index]!;
      };
      return { uploadImage, next };
    }

    const tick = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms));
    const URL_A = '/api/share/a/preview';
    const URL_B = '/api/share/b/preview';

    function typed(editor: AnyEditor, ...blocks: object[]) {
      editor.replaceBlocks(editor.document, blocks as never);
      editor.setTextCursorPosition(editor.document[0]!.id, 'end');
      return editor.document[0]!.id;
    }

    it.each([
      ['Einfügen', paste],
      ['Hineinziehen', drop],
    ])('%s: noch nichts im Dokument, nur eine Ladeanzeige', async (_, add) => {
      const { uploadImage, next } = slow();
      const { editor, ydoc } = await open({ uploadImage });
      const before = inDoc(ydoc);
      add(editor, png());
      const upload = await next();
      expect(inDoc(ydoc)).toBe(before);
      expect(toast.loading).toHaveBeenCalled();
      upload.resolve(URL_A);
      await waitFor(() => expect(inDoc(ydoc)).toContain(URL_A));
      expect(toast.dismiss).toHaveBeenCalled();
      expect(inDoc(ydoc)).not.toContain('IMG_2041');
    });

    it('Vorschlagsmodus: das Bild kommt mit Adresse ins Y.Doc', async () => {
      const { uploadImage, next } = slow();
      const { editor, ydoc } = await open({ uploadImage });
      setSuggestionMode(ydoc, true);
      paste(editor, png());
      (await next()).resolve(URL_A);
      await waitFor(() => expect(inDoc(ydoc)).toContain(URL_A));
      expect(inDoc(ydoc).match(/<image /g)).toHaveLength(1);
      expect(inDoc(ydoc)).not.toContain('IMG_2041');
      expect(inDoc(ydoc)).not.toContain('url=""');
    });

    it('Vorschlagsmodus: ein gescheiterter Upload ändert nichts', async () => {
      const { uploadImage, next } = slow();
      const { editor, ydoc } = await open({ uploadImage });
      setSuggestionMode(ydoc, true);
      const before = inDoc(ydoc);
      paste(editor, png());
      (await next()).reject();
      await waitFor(() => expect(toast.error).toHaveBeenCalled());
      expect(inDoc(ydoc)).toBe(before);
    });

    it('Strg+Z nach einem gescheiterten Upload holt keinen Bildblock zurück', async () => {
      const { uploadImage, next } = slow();
      const { editor, ydoc } = await open({ uploadImage });
      typed(editor, { type: 'paragraph', content: 'Hallo' });
      paste(editor, png());
      const upload = await next();
      await tick(900);
      upload.reject();
      await waitFor(() => expect(toast.error).toHaveBeenCalled());
      editor.undo();
      await tick();
      expect(inDoc(ydoc)).not.toContain('<image');
      expect(inDoc(ydoc)).not.toContain('IMG_2041');
    });

    it('nach einem Erfolg nimmt ein Strg+Z das ganze Bild zurück', async () => {
      const { uploadImage, next } = slow();
      const { editor, ydoc } = await open({ uploadImage });
      typed(editor, { type: 'paragraph', content: 'Hallo' });
      paste(editor, png());
      (await next()).resolve(URL_A);
      await waitFor(() => expect(inDoc(ydoc)).toContain(URL_A));
      editor.undo();
      await tick();
      expect(inDoc(ydoc)).not.toContain('<image');
      expect(inDoc(ydoc)).toContain('Hallo');
    });

    it('wird der Zielabsatz beschrieben, bleibt er und das Bild kommt dahinter', async () => {
      const { uploadImage, next } = slow();
      const { editor, ydoc } = await open({ uploadImage });
      const target = typed(editor, { type: 'paragraph' });
      paste(editor, png());
      const upload = await next();
      editor.updateBlock(target, { content: 'von jemand anderem' });
      upload.resolve(URL_A);
      await waitFor(() => expect(inDoc(ydoc)).toContain(URL_A));
      expect(editor.document.slice(0, 2).map((b) => b.type)).toEqual(['paragraph', 'image']);
      expect(inDoc(ydoc)).toContain('von jemand anderem');
    });

    it('wird der Zielblock gelöscht, landet das Bild beim Cursor', async () => {
      const { uploadImage, next } = slow();
      const { editor, ydoc } = await open({ uploadImage });
      const target = typed(
        editor,
        { type: 'paragraph', content: 'Ziel' },
        { type: 'paragraph', content: 'Rest' }
      );
      paste(editor, png());
      const upload = await next();
      editor.removeBlocks([target]);
      upload.resolve(URL_A);
      await waitFor(() => expect(inDoc(ydoc)).toContain(URL_A));
      expect(inDoc(ydoc)).toContain('Rest');
      expect(inDoc(ydoc)).not.toContain('Ziel');
    });

    it('ein leerer Zielabsatz mit Unterblöcken wird nicht ersetzt', async () => {
      const { uploadImage, next } = slow();
      const { editor, ydoc } = await open({ uploadImage });
      typed(editor, {
        type: 'paragraph',
        children: [{ type: 'paragraph', content: 'Kind von jemand anderem' }],
      });
      paste(editor, png());
      (await next()).resolve(URL_A);
      await waitFor(() => expect(inDoc(ydoc)).toContain(URL_A));
      expect(editor.document.slice(0, 2).map((b) => b.type)).toEqual(['paragraph', 'image']);
      expect(inDoc(ydoc)).toContain('Kind von jemand anderem');
    });

    it('ein gescheiterter Upload lässt Unterblöcke stehen', async () => {
      const { uploadImage, next } = slow();
      const { editor, ydoc } = await open({ uploadImage });
      typed(editor, {
        type: 'paragraph',
        children: [{ type: 'paragraph', content: 'Kind von jemand anderem' }],
      });
      const before = inDoc(ydoc);
      paste(editor, png());
      (await next()).reject();
      await waitFor(() => expect(toast.error).toHaveBeenCalled());
      expect(inDoc(ydoc)).toBe(before);
    });

    it('zwei Dateien: scheitert die erste, kommt die zweite trotzdem', async () => {
      const { uploadImage, next } = slow();
      const { editor, ydoc } = await open({ uploadImage });
      paste(editor, png(), png());
      (await next(0)).reject();
      (await next(1)).resolve(URL_B);
      await waitFor(() => expect(inDoc(ydoc)).toContain(URL_B));
      expect(inDoc(ydoc).match(/<image /g)).toHaveLength(1);
      expect(toast.error).toHaveBeenCalledTimes(1);
    });

    it('zwei Dateien behalten ihre Reihenfolge', async () => {
      const { uploadImage, next } = slow();
      const { editor, ydoc } = await open({ uploadImage });
      drop(editor, png(), png());
      (await next(0)).resolve(URL_A);
      (await next(1)).resolve(URL_B);
      await waitFor(() => expect(inDoc(ydoc)).toContain(URL_B));
      expect(images(editor).map((b) => b.props.url)).toEqual([URL_A, URL_B]);
    });

    it('ein Dokument nur zum Lesen lädt nichts hoch', async () => {
      const uploadImage = ok();
      const { editor, ydoc } = await open({ uploadImage, editable: false });
      const before = inDoc(ydoc);
      paste(editor, png());
      drop(editor, png());
      await tick();
      expect(uploadImage).not.toHaveBeenCalled();
      expect(inDoc(ydoc)).toBe(before);
    });
  });
});
