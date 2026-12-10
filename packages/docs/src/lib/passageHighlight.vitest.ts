// @vitest-environment jsdom
import { Editor, Mark, Node } from '@tiptap/core';
import { type Decoration, DecorationSet, type EditorView } from 'prosemirror-view';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { highlightPassages } from './passageHighlight';

// Minimal schema from @tiptap/core alone — the extension packages are not
// dependencies of this package.
const Document = Node.create({ name: 'doc', topNode: true, content: 'block+' });
const Paragraph = Node.create({
  name: 'paragraph',
  group: 'block',
  content: 'inline*',
  parseHTML: () => [{ tag: 'p' }],
  renderHTML: () => ['p', 0],
});
const Text = Node.create({ name: 'text', group: 'inline' });
const Bold = Mark.create({
  name: 'bold',
  parseHTML: () => [{ tag: 'strong' }],
  renderHTML: () => ['strong', 0],
});

type Part = string | [string, boolean];
const p = (...parts: Part[]) => ({
  type: 'paragraph',
  content: parts.map((part) =>
    typeof part === 'string'
      ? { type: 'text', text: part }
      : { type: 'text', text: part[0], ...(part[1] ? { marks: [{ type: 'bold' }] } : {}) }
  ),
});

// A real Tiptap editor: it owns the state, like in BlockNote.
function mount(...blocks: ReturnType<typeof p>[]) {
  const tiptap = new Editor({
    element: document.createElement('div'),
    extensions: [Document, Paragraph, Text, Bold],
    content: { type: 'doc', content: blocks },
  });
  const dispatched = vi.fn();
  tiptap.on('transaction', dispatched);
  return { view: tiptap.view, editor: { _tiptapEditor: tiptap }, dispatched };
}

/** The decorated ranges of the view's plugin decorations as [from, to] text. */
function marked(view: EditorView): string[] {
  const out: string[] = [];
  const sets = view.state.plugins
    .map((pl) => pl.props.decorations?.call(pl, view.state))
    .filter((s): s is DecorationSet => !!s && s !== DecorationSet.empty);
  for (const s of sets) {
    s.find().forEach((d: Decoration) => out.push(view.state.doc.textBetween(d.from, d.to)));
  }
  return out;
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('highlightPassages', () => {
  it('decorates a passage that is in the document, across mark boundaries', () => {
    const { view, editor } = mount(p('Der Verkehr ', ['wächst stark', true], ' weiter.'));
    highlightPassages(editor, ['Der Verkehr wächst stark weiter.']);
    expect(marked(view)).toEqual(['Der Verkehr wächst stark weiter.']);
  });

  it('ignores passages that are not found and markdown scaffolding', () => {
    const { view, editor } = mount(p('Erster Absatz.'), p('Zweiter Absatz.'));
    highlightPassages(editor, ['Gibt es nicht', '**Zweiter** Absatz.']);
    expect(marked(view)).toEqual(['Zweiter Absatz.']);
  });

  it('matches each paragraph of a multi-paragraph passage', () => {
    const { view, editor } = mount(p('Erster Absatz.'), p('Zweiter Absatz.'));
    highlightPassages(editor, ['Erster Absatz.\n\nZweiter Absatz.']);
    expect(marked(view)).toEqual(['Erster Absatz.', 'Zweiter Absatz.']);
  });

  it('changes nothing in the document and dispatches no transaction', () => {
    const { view, editor, dispatched } = mount(p('Der Verkehr wächst.'));
    const before = view.state.doc.toJSON();
    highlightPassages(editor, ['Der Verkehr wächst.']);
    expect(view.state.doc.toJSON()).toEqual(before);
    expect(dispatched).not.toHaveBeenCalled();
  });

  it('is removed by the returned cleanup', () => {
    const { view, editor } = mount(p('Der Verkehr wächst.'));
    const clear = highlightPassages(editor, ['Der Verkehr wächst.']);
    clear();
    expect(marked(view)).toEqual([]);
    clear();
  });

  it('is removed on the next input of the person', () => {
    const { view, editor } = mount(p('Der Verkehr wächst.'));
    highlightPassages(editor, ['Der Verkehr wächst.']);
    view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
    expect(marked(view)).toEqual([]);
  });

  it('is removed after 8 seconds', () => {
    const { view, editor } = mount(p('Der Verkehr wächst.'));
    highlightPassages(editor, ['Der Verkehr wächst.']);
    vi.advanceTimersByTime(7999);
    expect(marked(view)).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(marked(view)).toEqual([]);
  });

  it('keeps snake_case and 5*3 but strips paired emphasis and code', () => {
    const { view, editor } = mount(p('Nimm snake_case und 5*3 und Code.'));
    highlightPassages(editor, ['Nimm snake_case und 5*3 und `Code`.']);
    expect(marked(view)).toEqual(['Nimm snake_case und 5*3 und Code.']);
  });

  it('strips single-star and underscore emphasis at the line start and mid-line', () => {
    const { view, editor } = mount(p('Wir wollen mehr Radwege und mehr Busse.'));
    highlightPassages(editor, ['*Wir* wollen _mehr Radwege_ und *mehr Busse*.']);
    expect(marked(view)).toEqual(['Wir wollen mehr Radwege und mehr Busse.']);
  });

  it('handles a long run of unpaired markers in linear time (CodeQL ReDoS case)', () => {
    const { view, editor } = mount(p('Kurzer Text.'));
    const hostile = `__!${'**!a'.repeat(20000)}`;
    const started = performance.now();
    highlightPassages(editor, [hostile]);
    expect(performance.now() - started).toBeLessThan(500);
    expect(marked(view)).toEqual([]);
  });

  it('survives a sync that replaces the whole content with the same text', () => {
    // y-prosemirror applies remote updates by replacing the content; mapping
    // decorations through that would delete them all.
    const { view, editor } = mount(p('Der Verkehr wächst.'));
    highlightPassages(editor, ['Der Verkehr wächst.']);
    const { doc, tr } = view.state;
    view.dispatch(tr.replaceWith(0, doc.content.size, doc.content));
    expect(marked(view)).toEqual(['Der Verkehr wächst.']);
  });

  it('finds a passage that arrives in a later document state (collab update)', () => {
    const { view, editor } = mount(p('Alter Text.'));
    highlightPassages(editor, ['Er wächst stark.']);
    expect(marked(view)).toEqual([]);
    vi.advanceTimersByTime(2000);
    view.dispatch(view.state.tr.insertText(' Er wächst stark.', view.state.doc.content.size - 1));
    expect(marked(view)).toEqual(['Er wächst stark.']);
  });

  it('gives up silently after 5 seconds without a match', () => {
    const { view, editor } = mount(p('Alter Text.'));
    highlightPassages(editor, ['Er wächst stark.']);
    vi.advanceTimersByTime(5000);
    view.dispatch(view.state.tr.insertText(' Er wächst stark.', view.state.doc.content.size - 1));
    expect(marked(view)).toEqual([]);
  });

  it('removes the highlight at once when cleaned up, without waiting for the timer', () => {
    const { view, editor } = mount(p('Der Verkehr wächst.'));
    const clear = highlightPassages(editor, ['Der Verkehr wächst.']);
    clear();
    expect(marked(view)).toEqual([]);
    // Our timers are gone: running them out changes nothing and throws nothing.
    expect(() => vi.advanceTimersByTime(10000)).not.toThrow();
    expect(marked(view)).toEqual([]);
  });

  it('survives a later transaction (Tiptap keeps the plugin) and never reaches the document', () => {
    const { view, editor } = mount(p('Der Verkehr wächst.'), p('Zweiter Absatz.'));
    highlightPassages(editor, ['Der Verkehr wächst.']);
    const before = view.state.doc.toJSON();
    view.dispatch(view.state.tr.insertText('Neu: ', view.state.doc.content.size - 1));
    expect(marked(view)).toEqual(['Der Verkehr wächst.']);
    expect(view.dom.querySelector('.chat-edit-highlight')?.textContent).toBe('Der Verkehr wächst.');
    // Only the explicit insert changed the document; the decoration is no content.
    expect(view.state.doc.toJSON().content[0]).toEqual(before.content[0]);
  });
});
