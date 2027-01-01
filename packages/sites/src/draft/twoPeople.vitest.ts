// @vitest-environment jsdom
import { slideBodyExtensions } from '@gruenerator/contracts/presentations-richtext';
import { siteRichTextExtensions } from '@gruenerator/contracts/sites-richtext';
import { Collaboration } from '@tiptap/extension-collaboration';
import { Editor, type Extensions } from '@tiptap/react';
import { afterEach, describe, expect, it } from 'vitest';
import * as Y from 'yjs';

/**
 * Two people in the same rich text, each with their own Y.Doc, connected the way Hocuspocus
 * connects them. This is the seam a `@tiptap/y-tiptap` update can break without any type error:
 * lost or doubled text, or an undo that takes back the other person's words. Sites and slides are
 * the two places that use the binding.
 */
const open: Editor[] = [];
afterEach(() => open.splice(0).forEach((editor) => editor.destroy()));

function person(extensions: Extensions, state?: Uint8Array) {
  const ydoc = new Y.Doc();
  if (state) Y.applyUpdate(ydoc, state);
  const fragment = ydoc.getXmlFragment('text');
  const editor = new Editor({
    element: document.createElement('div'),
    extensions: [...extensions, Collaboration.configure({ fragment })],
  });
  open.push(editor);
  return { ydoc, fragment, editor };
}
type Person = ReturnType<typeof person>;

const REMOTE = 'remote';

function sync(a: Person, b: Person) {
  const forA = Y.encodeStateAsUpdate(b.ydoc, Y.encodeStateVector(a.ydoc));
  const forB = Y.encodeStateAsUpdate(a.ydoc, Y.encodeStateVector(b.ydoc));
  Y.applyUpdate(a.ydoc, forA, REMOTE);
  Y.applyUpdate(b.ydoc, forB, REMOTE);
}

/** Live connection; the returned function cuts it. */
function connect(a: Person, b: Person) {
  sync(a, b);
  const toB = (update: Uint8Array, origin: unknown) => {
    if (origin !== REMOTE) Y.applyUpdate(b.ydoc, update, REMOTE);
  };
  const toA = (update: Uint8Array, origin: unknown) => {
    if (origin !== REMOTE) Y.applyUpdate(a.ydoc, update, REMOTE);
  };
  a.ydoc.on('update', toB);
  b.ydoc.on('update', toA);
  return () => {
    a.ydoc.off('update', toB);
    b.ydoc.off('update', toA);
  };
}

const type = ({ editor }: Person, text: string) =>
  editor.view.dispatch(editor.state.tr.insertText(text));

const paragraphs = ({ editor }: Person) => {
  const out: string[] = [];
  editor.state.doc.forEach((node) => void out.push(node.textContent));
  return out;
};

function expectSame(a: Person, b: Person) {
  expect(b.editor.getJSON()).toEqual(a.editor.getJSON());
  expect(b.fragment.toString()).toBe(a.fragment.toString());
}

/**
 * Both open a stored „eins“ / „zwei“; Anna's caret ends the first paragraph, Bernd's the second.
 * Stored by a third person, so the undo of either starts empty.
 */
function pair(extensions: Extensions) {
  const author = person(extensions);
  author.editor.commands.setContent('<p>eins</p><p>zwei</p>');
  const stored = Y.encodeStateAsUpdate(author.ydoc);
  const anna = person(extensions, stored);
  const bernd = person(extensions, stored);
  anna.editor.commands.setTextSelection(5);
  bernd.editor.commands.setTextSelection(11);
  return { anna, bernd, stored };
}

describe.each([
  ['site text', siteRichTextExtensions],
  ['slide body', slideBodyExtensions],
])('two people in one %s', (_, extensions) => {
  it('keeps every letter when both type at the same time', () => {
    const { anna, bernd } = pair(extensions);
    connect(anna, bernd);
    for (const i of [1, 2, 3, 4, 5]) {
      type(anna, `a${i}`);
      type(bernd, `b${i}`);
    }
    expect(paragraphs(anna)).toEqual(['einsa1a2a3a4a5', 'zweib1b2b3b4b5']);
    expectSame(anna, bernd);
  });

  it('keeps both texts when they type in the same paragraph', () => {
    const { anna, bernd } = pair(extensions);
    bernd.editor.commands.setTextSelection(1);
    connect(anna, bernd);
    for (const letter of 'Hallo') {
      type(anna, letter);
      type(bernd, letter.toUpperCase());
    }
    expect(paragraphs(anna)).toEqual(['HALLOeinsHallo', 'zwei']);
    expectSame(anna, bernd);
  });

  it('undoes and redoes only the own words', () => {
    const { anna, bernd } = pair(extensions);
    connect(anna, bernd);
    type(anna, ' Anna');
    type(bernd, ' Bernd');
    anna.editor.commands.undo();
    expect(paragraphs(bernd)).toEqual(['eins', 'zwei Bernd']);
    anna.editor.commands.redo();
    expect(paragraphs(bernd)).toEqual(['eins Anna', 'zwei Bernd']);
    bernd.editor.commands.undo();
    expect(paragraphs(anna)).toEqual(['eins Anna', 'zwei']);
    expectSame(anna, bernd);
  });

  it('merges what both wrote while disconnected, once', () => {
    const { anna, bernd } = pair(extensions);
    const disconnect = connect(anna, bernd);
    type(anna, ' vorher');
    disconnect();
    type(anna, ' offline');
    bernd.editor.chain().splitBlock().insertContent('drei').run();
    expect(paragraphs(bernd)).toEqual(['eins vorher', 'zwei', 'drei']);
    connect(anna, bernd);
    expect(paragraphs(anna)).toEqual(['eins vorher offline', 'zwei', 'drei']);
    expectSame(anna, bernd);
    type(anna, '!');
    expect(paragraphs(bernd)[0]).toBe('eins vorher offline!');
  });

  it('does not write to a stored text by opening it', () => {
    const { anna, stored } = pair(extensions);
    expect(Y.encodeStateAsUpdate(anna.ydoc)).toEqual(stored);
  });
});
