// @vitest-environment jsdom
import { Schema } from 'prosemirror-model';
import { EditorState } from 'prosemirror-state';
import { Decoration, DecorationSet, EditorView } from 'prosemirror-view';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { highlightPassages } from './passageHighlight';

const schema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: { group: 'block', content: 'text*', toDOM: () => ['p', 0] },
    text: {},
  },
  marks: { strong: { toDOM: () => ['strong', 0] } },
});

const p = (...parts: Array<string | [string, boolean]>) =>
  schema.node(
    'paragraph',
    null,
    parts.map((part) =>
      typeof part === 'string'
        ? schema.text(part)
        : schema.text(part[0], part[1] ? [schema.marks.strong.create()] : [])
    )
  );

function mount(...blocks: ReturnType<typeof p>[]) {
  const dispatched = vi.fn();
  const view = new EditorView(document.createElement('div'), {
    state: EditorState.create({ doc: schema.node('doc', null, blocks) }),
    dispatchTransaction: (tr) => {
      dispatched(tr);
      view.updateState(view.state.apply(tr));
    },
  });
  return { view, dispatched };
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
    const { view } = mount(p('Der Verkehr ', ['wächst stark', true], ' weiter.'));
    highlightPassages(view, ['Der Verkehr wächst stark weiter.']);
    expect(marked(view)).toEqual(['Der Verkehr wächst stark weiter.']);
  });

  it('ignores passages that are not found and markdown scaffolding', () => {
    const { view } = mount(p('Erster Absatz.'), p('Zweiter Absatz.'));
    highlightPassages(view, ['Gibt es nicht', '**Zweiter** Absatz.']);
    expect(marked(view)).toEqual(['Zweiter Absatz.']);
  });

  it('matches each paragraph of a multi-paragraph passage', () => {
    const { view } = mount(p('Erster Absatz.'), p('Zweiter Absatz.'));
    highlightPassages(view, ['Erster Absatz.\n\nZweiter Absatz.']);
    expect(marked(view)).toEqual(['Erster Absatz.', 'Zweiter Absatz.']);
  });

  it('changes nothing in the document and dispatches no transaction', () => {
    const { view, dispatched } = mount(p('Der Verkehr wächst.'));
    const before = view.state.doc.toJSON();
    highlightPassages(view, ['Der Verkehr wächst.']);
    expect(view.state.doc.toJSON()).toEqual(before);
    expect(dispatched).not.toHaveBeenCalled();
  });

  it('is removed by the returned cleanup', () => {
    const { view } = mount(p('Der Verkehr wächst.'));
    const clear = highlightPassages(view, ['Der Verkehr wächst.']);
    clear();
    expect(marked(view)).toEqual([]);
    clear();
  });

  it('is removed on the next input of the person', () => {
    const { view } = mount(p('Der Verkehr wächst.'));
    highlightPassages(view, ['Der Verkehr wächst.']);
    view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
    expect(marked(view)).toEqual([]);
  });

  it('is removed after 8 seconds', () => {
    const { view } = mount(p('Der Verkehr wächst.'));
    highlightPassages(view, ['Der Verkehr wächst.']);
    vi.advanceTimersByTime(7999);
    expect(marked(view)).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(marked(view)).toEqual([]);
  });

  it('keeps snake_case and 5*3 but strips paired emphasis and code', () => {
    const { view } = mount(p('Nimm snake_case und 5*3 und Code.'));
    highlightPassages(view, ['Nimm snake_case und 5*3 und `Code`.']);
    expect(marked(view)).toEqual(['Nimm snake_case und 5*3 und Code.']);
  });

  it('finds a passage that arrives in a later document state (collab update)', () => {
    const { view } = mount(p('Alter Text.'));
    highlightPassages(view, ['Er wächst stark.']);
    expect(marked(view)).toEqual([]);
    vi.advanceTimersByTime(2000);
    view.dispatch(view.state.tr.insertText(' Er wächst stark.', view.state.doc.content.size - 1));
    expect(marked(view)).toEqual(['Er wächst stark.']);
  });

  it('gives up silently after 5 seconds without a match', () => {
    const { view } = mount(p('Alter Text.'));
    highlightPassages(view, ['Er wächst stark.']);
    vi.advanceTimersByTime(5000);
    view.dispatch(view.state.tr.insertText(' Er wächst stark.', view.state.doc.content.size - 1));
    expect(marked(view)).toEqual([]);
  });

  it('removes the highlight at once when cleaned up, without waiting for the timer', () => {
    const { view } = mount(p('Der Verkehr wächst.'));
    const clear = highlightPassages(view, ['Der Verkehr wächst.']);
    clear();
    expect(vi.getTimerCount()).toBe(0);
    expect(marked(view)).toEqual([]);
  });
});
