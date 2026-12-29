// @vitest-environment jsdom
import {
  BlockNoteEditor,
  BlockNoteSchema,
  defaultBlockSpecs,
  defaultInlineContentSpecs,
} from '@blocknote/core';
import { SuggestionMenu } from '@blocknote/core/extensions';
import { withCollaboration } from '@blocknote/core/yjs';
import { injectHtmlIntoFragment } from '@gruenerator/shared/yjs';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import * as Y from 'yjs';

import { DocsProvider, type DocsAdapter } from '../../context/DocsContext';
import fixture055 from '../../lib/__fixtures__/yjsDoc-blocknote-0.55.json';
import { setSuggestionMode } from '../../lib/suggestionMode';

import { BlockNoteEditor as DocsEditor, type BlockNoteEditorProps } from './BlockNoteEditor';
import { Mention } from './Mention';
import { docsEditorSchema } from './schema';

/** The schema of a tab still running the release before the article blocks. */
const oldSchema = BlockNoteSchema.create({
  blockSpecs: defaultBlockSpecs,
  inlineContentSpecs: { ...defaultInlineContentSpecs, mention: Mention },
});

// What the server writes for a chat edit (the round trip's HTML forms).
const ARTICLE_HTML =
  '<figure data-credit="Foto: Anna" data-wide="true"><img src="/a.jpg" alt="Fluss">' +
  '<figcaption>Am Fluss</figcaption></figure>' +
  '<blockquote><p>Wir bauen<br>jetzt.</p><footer>Anna, Sprecherin</footer></blockquote>' +
  '<aside data-block="info-box"><p>Baubeginn: Mai<br>Kosten: 2 Mio.</p></aside>' +
  '<p>Ende</p>';

function fakeAwareness(initial: Record<string, unknown> = {}) {
  const states = new Map<number, Record<string, unknown>>();
  let local = initial;
  return {
    getStates: () => states,
    getLocalState: () => local,
    setLocalStateField: (k: string, v: unknown) => {
      local = { ...local, [k]: v };
    },
    on: () => {},
    off: () => {},
  };
}

/* eslint-disable @typescript-eslint/no-explicit-any */
type AnyEditor = BlockNoteEditor<any, any, any>;

const editors: AnyEditor[] = [];
afterEach(() => {
  editors.splice(0).forEach((e) => e.unmount());
});

function open(doc: Y.Doc, schema: any, name = 'doc'): AnyEditor {
  const editor = BlockNoteEditor.create(
    withCollaboration({
      schema,
      collaboration: {
        fragment: doc.getXmlFragment(name),
        user: { name: 'Test', color: '#FF0000' },
        provider: { awareness: fakeAwareness() } as any,
      },
    })
  ) as unknown as AnyEditor;
  editors.push(editor);
  editor.mount(document.createElement('div'));
  return editor;
}
/* eslint-enable @typescript-eslint/no-explicit-any */

const settle = () => new Promise((r) => setTimeout(r, 20));

function articleDoc(): Y.Doc {
  const doc = new Y.Doc();
  injectHtmlIntoFragment(doc.getXmlFragment('doc'), ARTICLE_HTML);
  return doc;
}

/** Two clients of one document: every update goes to the other side. */
function syncedPair(source: Y.Doc): [Y.Doc, Y.Doc] {
  const a = new Y.Doc();
  const b = new Y.Doc();
  for (const [from, to] of [
    [a, b],
    [b, a],
  ] as const) {
    from.on('update', (update: Uint8Array, origin: unknown) => {
      if (origin !== 'sync') Y.applyUpdate(to, update, 'sync');
    });
  }
  Y.applyUpdate(a, Y.encodeStateAsUpdate(source));
  return [a, b];
}

const byType = (editor: AnyEditor, type: string) =>
  editor.document.find((block) => block.type === type);

const xml = (doc: Y.Doc) => doc.getXmlFragment('doc').toString();

describe('article blocks', () => {
  it('neues Schema: Bild, Zitat und Infobox laden mit allen Angaben', async () => {
    const doc = articleDoc();
    const before = xml(doc);
    let writes = 0;
    doc.on('update', () => writes++);
    const editor = open(doc, docsEditorSchema);
    await settle();

    expect(byType(editor, 'image')?.props).toMatchObject({
      url: '/a.jpg',
      name: 'Fluss',
      caption: 'Am Fluss',
      credit: 'Foto: Anna',
      wide: true,
    });
    expect(byType(editor, 'quote')).toMatchObject({
      props: { cite: 'Anna, Sprecherin' },
      content: [{ text: 'Wir bauen\njetzt.' }],
    });
    expect(byType(editor, 'infoBox')).toMatchObject({
      content: [{ text: 'Baubeginn: Mai\nKosten: 2 Mio.' }],
    });
    expect(writes).toBe(0);
    expect(xml(doc)).toBe(before);
  });

  it('opening a stored document without the new props writes nothing', async () => {
    const plain = new Y.Doc();
    injectHtmlIntoFragment(
      plain.getXmlFragment('doc'),
      '<img src="/a.jpg" alt="x"><blockquote><p>Zitat</p></blockquote><p>Text</p>'
    );
    // As stored by the previous release: no credit, wide or cite at all.
    const old = new Y.Doc();
    Y.applyUpdate(old, Y.encodeStateAsUpdate(plain));
    for (const container of old.getXmlFragment('doc').createTreeWalker(() => true)) {
      if (!(container instanceof Y.XmlElement)) continue;
      for (const key of ['credit', 'wide', 'cite']) container.removeAttribute(key);
      // What people have set on real documents.
      if (container.nodeName === 'image') {
        container.setAttribute('previewWidth', 320 as unknown as string);
        container.setAttribute('textAlignment', 'center');
      }
      if (container.nodeName === 'quote') container.setAttribute('textColor', 'red');
    }

    const fixture = new Y.Doc();
    Y.applyUpdate(fixture, new Uint8Array(Buffer.from(fixture055.update, 'base64')));

    for (const [doc, name] of [
      [old, 'doc'],
      [fixture, fixture055.fragment],
    ] as const) {
      const before = doc.getXmlFragment(name).toString();
      let writes = 0;
      doc.on('update', () => writes++);
      const editor = open(doc, docsEditorSchema, name);
      await settle();
      if (doc === old) {
        expect(byType(editor, 'image')?.props).toMatchObject({
          previewWidth: 320,
          textAlignment: 'center',
        });
        expect(byType(editor, 'quote')?.props).toMatchObject({ textColor: 'red' });
      }
      expect(writes).toBe(0);
      expect(doc.getXmlFragment(name).toString()).toBe(before);
    }
  });

  it('altes Schema löscht eine Infobox aus dem gemeinsamen Doc', async () => {
    const [a, b] = syncedPair(articleDoc());
    const current = open(a, docsEditorSchema);
    await settle();
    expect(byType(current, 'infoBox')).toBeDefined();

    open(b, oldSchema);
    await settle();

    expect(xml(a)).not.toContain('infobox');
    expect(xml(a)).not.toContain('Baubeginn');
    expect(byType(current, 'infoBox')).toBeUndefined();
  });

  it('altes Schema behält Zitat und Bild; ihre Angaben gehen erst verloren, wenn es genau diesen Block ändert', async () => {
    const [a, b] = syncedPair(articleDoc());
    const current = open(a, docsEditorSchema);
    const stale = open(b, oldSchema);
    await settle();

    const image = byType(stale, 'image')!;
    const quote = byType(stale, 'quote')!;
    expect(image.props).toMatchObject({ url: '/a.jpg', caption: 'Am Fluss' });
    expect(quote.content).toMatchObject([{ text: 'Wir bauen\njetzt.' }]);

    stale.updateBlock(byType(stale, 'paragraph')!, { content: 'Neues Ende' });
    await settle();
    expect(byType(current, 'image')?.props).toMatchObject({ credit: 'Foto: Anna', wide: true });
    expect(byType(current, 'quote')?.props).toMatchObject({ cite: 'Anna, Sprecherin' });

    stale.updateBlock(quote, { content: 'Geändert' });
    await settle();
    expect(byType(current, 'quote')).toMatchObject({
      props: { cite: '' },
      content: [{ text: 'Geändert' }],
    });
    expect(byType(current, 'image')?.props).toMatchObject({ credit: 'Foto: Anna' });

    stale.updateBlock(image, { props: { caption: 'Neu' } });
    await settle();
    expect(byType(current, 'image')?.props).toMatchObject({
      url: '/a.jpg',
      caption: 'Neu',
      credit: '',
      wide: false,
    });
  });

  it('Schema aus PR 1 behält alles, auch nach einer Änderung im selben Block', async () => {
    const [a, b] = syncedPair(articleDoc());
    const first = open(a, docsEditorSchema);
    const second = open(b, docsEditorSchema);
    await settle();

    second.updateBlock(byType(second, 'quote')!, { content: 'Geändert' });
    second.updateBlock(byType(second, 'image')!, { props: { caption: 'Neu' } });
    second.updateBlock(byType(second, 'infoBox')!, { content: 'Neuer Kasten' });
    await settle();

    expect(byType(first, 'quote')?.props).toMatchObject({ cite: 'Anna, Sprecherin' });
    expect(byType(first, 'image')?.props).toMatchObject({
      caption: 'Neu',
      credit: 'Foto: Anna',
      wide: true,
    });
    expect(byType(first, 'infoBox')).toMatchObject({ content: [{ text: 'Neuer Kasten' }] });
  });

  it('shows credit, quote source and info box in the editor', async () => {
    const editor = open(articleDoc(), docsEditorSchema);
    await settle();
    const dom = editor.prosemirrorView.dom;

    const figure = dom.querySelector('[data-content-type="image"]')!;
    expect(figure.getAttribute('data-wide')).toBe('true');
    expect(figure.querySelector('.bn-file-caption')?.nextElementSibling?.textContent).toBe(
      'Foto: Anna'
    );
    expect(dom.querySelector('[data-content-type="quote"] footer')?.textContent).toBe(
      'Anna, Sprecherin'
    );
    expect(dom.querySelector('aside[role="note"]')?.textContent).toContain('Baubeginn: Mai');

    editor.updateBlock(byType(editor, 'quote')!, { props: { cite: 'Berta' } });
    editor.updateBlock(byType(editor, 'image')!, { props: { credit: 'Foto: Carl' } });
    await settle();
    expect(dom.querySelector('[data-content-type="quote"] footer')?.textContent).toBe('Berta');
    expect(dom.querySelector('.docs-image-credit')?.textContent).toBe('Foto: Carl');
  });

  it('keeps what the default image and quote blocks offer', () => {
    const { image, quote } = docsEditorSchema.blockSpecs;
    expect(Object.keys(image.config.propSchema)).toEqual(
      expect.arrayContaining(Object.keys(defaultBlockSpecs.image.config.propSchema))
    );
    expect(image.implementation.meta.fileBlockAccept).toEqual(['image/*']);
    // Input rules `> ` and Mod-Alt-q.
    expect(quote.extensions).toBe(defaultBlockSpecs.quote.extensions);
  });

  it('exports the round trip HTML forms and reads them back', async () => {
    const editor = open(articleDoc(), docsEditorSchema);
    await settle();
    const html = await editor.blocksToHTMLLossy(editor.document);
    const parsed = new DOMParser().parseFromString(html, 'text/html').body;

    const figure = parsed.querySelector('figure[data-credit="Foto: Anna"][data-wide="true"]')!;
    expect(figure.querySelector('img')?.getAttribute('alt')).toBe('Fluss');
    expect(figure.querySelector('figcaption')?.textContent).toBe('Am Fluss');
    expect(parsed.querySelector('blockquote > p br')).not.toBeNull();
    expect(parsed.querySelector('blockquote > p + footer')?.textContent).toBe('Anna, Sprecherin');
    expect(parsed.querySelector('aside[data-block="info-box"] > p br')).not.toBeNull();

    const back = await editor.tryParseHTMLToBlocks(html);
    expect(back.map((block) => block.type)).toEqual(['image', 'quote', 'infoBox', 'paragraph']);
    expect(back[0]?.props).toMatchObject({
      caption: 'Am Fluss',
      credit: 'Foto: Anna',
      wide: true,
    });
    expect(back[1]).toMatchObject({
      props: { cite: 'Anna, Sprecherin' },
      content: [{ text: 'Wir bauen\njetzt.' }],
    });
    expect(back[2]).toMatchObject({ content: [{ text: 'Baubeginn: Mai\nKosten: 2 Mio.' }] });
  });

  const TWO_PARAGRAPHS = '<p>Erster Absatz.</p><p>Zweiter Absatz.</p>';
  const JOINED = [{ text: 'Erster Absatz.\nZweiter Absatz.' }];

  it('keeps the paragraphs of a pasted quote and info box apart like the default schema', async () => {
    const editor = open(new Y.Doc(), docsEditorSchema);
    const plain = open(new Y.Doc(), oldSchema);
    const html = `<blockquote>${TWO_PARAGRAPHS}</blockquote>`;
    const markdown = '> Erster Absatz.\n>\n> Zweiter Absatz.';

    for (const [parsed, expected] of [
      [await editor.tryParseHTMLToBlocks(html), await plain.tryParseHTMLToBlocks(html)],
      [
        await editor.tryParseMarkdownToBlocks(markdown),
        await plain.tryParseMarkdownToBlocks(markdown),
      ],
    ]) {
      expect(expected).toMatchObject([{ type: 'quote', content: JOINED }]);
      expect(parsed?.map((b) => [b.type, b.content])).toEqual(
        expected?.map((b) => [b.type, b.content])
      );
    }

    const [cited] = await editor.tryParseHTMLToBlocks(
      `<blockquote>${TWO_PARAGRAPHS}<footer>Anna</footer></blockquote>`
    );
    expect(cited).toMatchObject({ props: { cite: 'Anna' }, content: JOINED });

    const box = await editor.tryParseHTMLToBlocks(
      `<aside data-block="info-box">${TWO_PARAGRAPHS}</aside>`
    );
    expect(box).toMatchObject([{ type: 'infoBox', content: JOINED }]);
  });

  it('reads a line break in a pasted quote source as a space', async () => {
    const editor = open(new Y.Doc(), docsEditorSchema);
    const [quote] = await editor.tryParseHTMLToBlocks(
      '<blockquote><p>Zitat</p><footer>Anna<br>Sprecherin</footer></blockquote>'
    );
    expect(quote).toMatchObject({ props: { cite: 'Anna Sprecherin' } });
  });

  it('keeps credit and width of an image without caption, and ignores other asides', async () => {
    const editor = open(new Y.Doc(), docsEditorSchema);
    const [image, ...rest] = await editor.tryParseHTMLToBlocks(
      '<figure data-credit="Foto: Anna" data-wide="true"><img src="/a.jpg" alt="x"></figure>' +
        '<aside><p>Randnotiz</p></aside>'
    );
    expect(image).toMatchObject({ type: 'image', props: { credit: 'Foto: Anna', wide: true } });
    expect(rest.map((block) => block.type)).toEqual(['paragraph']);
  });
});

class Box {
  x = 0;
  y = 0;
  width = 0;
  height = 0;
  top = 0;
  left = 0;
  right = 0;
  bottom = 0;
  toJSON() {
    return { ...this };
  }
}

describe('inserting and editing the article details', () => {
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
    // The suggestion menu scrolls its selected item into view and keeps the caret's box.
    Element.prototype.scrollIntoView ??= () => {};
    Element.prototype.getBoundingClientRect = () => new Box() as DOMRect;
  });
  afterEach(cleanup);

  const adapter = {
    getApiBaseUrl: () => '/api',
    fetch: () => Promise.reject(new Error('unused')),
    navigateToDocument: () => {},
  } as unknown as DocsAdapter;

  async function openDocs(props: Partial<BlockNoteEditorProps> = {}) {
    const ydoc = new Y.Doc();
    let ready: AnyEditor | null = null;
    render(
      <DocsProvider adapter={adapter}>
        <DocsEditor
          documentId="d1"
          ydoc={ydoc}
          provider={
            {
              awareness: fakeAwareness({ user: { id: 'u', name: 'Test', color: '#ff0000' } }),
              on: () => {},
              off: () => {},
            } as never
          }
          showComments={false}
          showDictationButton={false}
          useStaticFormattingToolbar
          localUser={{ id: 'u', name: 'Test' }}
          onEditorReady={(e) => (ready = e as unknown as AnyEditor)}
          {...props}
        />
      </DocsProvider>
    );
    // The awareness user turns collaboration on.
    await waitFor(() => expect(ready).not.toBeNull());
    return { editor: ready as unknown as AnyEditor, ydoc };
  }

  function select(editor: AnyEditor, block: object) {
    editor.replaceBlocks(editor.document, [block, { type: 'paragraph', content: 'Ende' }] as never);
    editor.setTextCursorPosition(editor.document[0]!.id, 'end');
  }

  const IMAGE = { type: 'image', props: { url: '/a.jpg' } };
  const QUOTE = { type: 'quote', content: 'Wir fahren.' };
  const button = (name: string) => screen.findByRole('button', { name });
  const first = (editor: AnyEditor) => editor.document[0]!;
  const inDoc = (ydoc: Y.Doc) => ydoc.getXmlFragment('document-store').toString();

  /** Keyboard only: open the field with Enter, type, confirm with Enter. */
  async function fill(label: string, value: string) {
    const user = userEvent.setup();
    (await button(label)).focus();
    await user.keyboard('{Enter}');
    const input = await screen.findByRole('textbox', { name: label });
    await waitFor(() => expect(document.activeElement).toBe(input));
    await user.keyboard(value);
    await user.keyboard('{Enter}');
    await waitFor(() => expect(screen.queryByRole('textbox', { name: label })).toBeNull());
  }

  it('the slash menu entry „Infobox“ inserts an info box', async () => {
    const { editor } = await openDocs();
    editor.focus();
    editor.getExtension(SuggestionMenu)!.openSuggestionMenu('/');
    editor.insertInlineContent('infob');
    await screen.findByText('Infobox');
    fireEvent.keyDown(editor.prosemirrorView!.dom, { key: 'Enter' });
    await waitFor(() => expect(first(editor).type).toBe('infoBox'));
    expect(first(editor).content).toEqual([]);
  });

  it('sets alt text, credit and width of an image with the keyboard', async () => {
    const { editor } = await openDocs();
    select(editor, IMAGE);
    await fill('Alt-Text', 'Baum im Park');
    await fill('Nachweis', 'Foto: Anna');
    const user = userEvent.setup();
    const wide = await button('Breit');
    expect(wide.getAttribute('aria-pressed')).toBe('false');
    wide.focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(wide.getAttribute('aria-pressed')).toBe('true'));
    expect(first(editor).props).toMatchObject({
      name: 'Baum im Park',
      credit: 'Foto: Anna',
      wide: true,
    });
    await user.keyboard(' ');
    await waitFor(() => expect(first(editor).props).toMatchObject({ wide: false }));
    // BlockNote's „rename“ would be a second field for the alt text.
    expect(screen.queryByRole('button', { name: /umbenennen/i })).toBeNull();
  });

  it('sets the source of a quote with the keyboard', async () => {
    const { editor } = await openDocs();
    select(editor, QUOTE);
    await fill('Quelle', 'Jo Kern, Stadtrat');
    expect(first(editor)).toMatchObject({
      type: 'quote',
      props: { cite: 'Jo Kern, Stadtrat' },
      content: [{ text: 'Wir fahren.' }],
    });
  });

  it('offers each field only on its block', async () => {
    const { editor } = await openDocs();
    select(editor, QUOTE);
    await button('Quelle');
    expect(screen.queryByRole('button', { name: 'Alt-Text' })).toBeNull();
    editor.setTextCursorPosition(editor.document[1]!.id);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Quelle' })).toBeNull());
  });

  it('an image without a picture has no details yet', async () => {
    const { editor } = await openDocs();
    select(editor, { type: 'image' });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole('button', { name: 'Alt-Text' })).toBeNull();
  });

  it('has no controls for readers', async () => {
    const { editor } = await openDocs({ editable: false });
    select(editor, IMAGE);
    await new Promise((resolve) => setTimeout(resolve, 50));
    for (const name of ['Alt-Text', 'Nachweis', 'Breit', 'Quelle']) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
  });

  it.each([
    ['Alt-Text', IMAGE],
    ['Quelle', QUOTE],
  ])('the field „%s“ and its button are axe clean', async (label, block) => {
    const { editor } = await openDocs();
    select(editor, block);
    const trigger = await button(label);
    fireEvent.click(trigger);
    const input = await screen.findByRole('textbox', { name: label });
    for (const element of [trigger, input.closest('[role="dialog"]')!]) {
      expect((await axe(element)).violations).toEqual([]);
    }
  });

  it('leaves Tab to the browser while the floating toolbar is open', async () => {
    const { editor } = await openDocs({ useStaticFormattingToolbar: false });
    select(editor, IMAGE);
    editor.focus();
    await button('Alt-Text');
    expect(fireEvent.keyDown(editor.prosemirrorView!.dom, { key: 'Tab' })).toBe(true);
  });

  // Track changes keeps a changed block attribute as a mark on the node, which
  // Yjs does not store: everyone else gets the new value at once.
  it('im Vorschlagsmodus gilt eine Angabe sofort für alle', async () => {
    const { editor, ydoc } = await openDocs();
    select(editor, IMAGE);
    setSuggestionMode(ydoc, true);
    await fill('Nachweis', 'Foto: Anna');

    const copy = new Y.Doc();
    Y.applyUpdate(copy, Y.encodeStateAsUpdate(ydoc));
    const other = open(copy, docsEditorSchema, 'document-store');
    await settle();
    expect(byType(other, 'image')?.props).toMatchObject({ credit: 'Foto: Anna' });
    const marks: string[] = [];
    other.prosemirrorState.doc.descendants((node) => {
      marks.push(...node.marks.map((mark) => mark.type.name));
    });
    expect(marks).toEqual([]);
  });
});
