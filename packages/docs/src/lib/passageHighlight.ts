import { type Node as PMNode } from 'prosemirror-model';
import { Plugin, PluginKey, type EditorState } from 'prosemirror-state';
import { Decoration, DecorationSet, type EditorView } from 'prosemirror-view';

/**
 * Marks the passages a chat edit just changed. A ProseMirror plugin decoration:
 * local to this view, no transaction, no mark, nothing in the Y.Doc — other
 * collaborators never see it.
 */

const HIGHLIGHT_MS = 8000;
const MIN_LENGTH = 3;
// Input that ends the highlight: the person starts working in the document.
const INPUT_EVENTS = ['keydown', 'beforeinput', 'paste', 'cut', 'drop'] as const;

const highlightKey = new PluginKey<DecorationSet>('gruenerator-passage-highlight');

/** A passage as the editor shows it: markdown scaffolding gone, whitespace collapsed. */
function passageLines(passage: string): string[] {
  return passage
    .split(/\n+/)
    .map((line) =>
      line
        .replace(/^\s*(?:#{1,6}\s+|>\s*|[-*+]\s+|\d+[.)]\s+)/, '')
        .replace(/(\*\*|__|~~|[*_`])/g, '')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter((line) => line.length >= MIN_LENGTH);
}

/** One textblock as collapsed text plus the document position of each character. */
function blockText(node: PMNode, start: number): { text: string; positions: number[] } {
  let text = '';
  const positions: number[] = [];
  node.forEach((child, offset) => {
    const pos = start + offset;
    if (child.isText) {
      for (let i = 0; i < child.text!.length; i++) {
        const ch = child.text![i];
        const isSpace = /\s/.test(ch);
        if (isSpace && text.endsWith(' ')) continue;
        text += isSpace ? ' ' : ch;
        positions.push(pos + i);
      }
    } else {
      text += '￼';
      positions.push(pos);
    }
  });
  return { text, positions };
}

function buildDecorations(doc: PMNode, passages: readonly string[]): DecorationSet {
  const lines = passages.flatMap(passageLines);
  if (lines.length === 0) return DecorationSet.empty;
  const decorations: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    const { text, positions } = blockText(node, pos + 1);
    for (const line of lines) {
      const at = text.indexOf(line);
      if (at === -1) continue;
      decorations.push(
        Decoration.inline(positions[at], positions[at + line.length - 1] + 1, {
          class: 'chat-edit-highlight',
          style: 'background-color: rgba(0, 85, 56, 0.18); border-radius: 2px;',
        })
      );
    }
    return false;
  });
  return DecorationSet.create(doc, decorations);
}

/**
 * Highlights every passage that appears in the document; ones that do not are
 * ignored. The highlight ends on the person's next input or after 8 s; the
 * returned function ends it early (idempotent).
 */
export function highlightPassages(view: EditorView, passages: readonly string[]): () => void {
  // A newer highlight replaces an older one.
  if (highlightKey.getState(view.state)) {
    view.updateState(
      view.state.reconfigure({
        plugins: view.state.plugins.filter((p) => p.spec.key !== highlightKey),
      })
    );
  }
  const found = buildDecorations(view.state.doc, passages);
  if (found === DecorationSet.empty) return () => {};

  const plugin = new Plugin<DecorationSet>({
    key: highlightKey,
    state: {
      init: () => found,
      apply: (tr, set) => (tr.docChanged ? set.map(tr.mapping, tr.doc) : set),
    },
    props: {
      decorations: (state: EditorState) => highlightKey.getState(state),
    },
  });
  view.updateState(view.state.reconfigure({ plugins: [...view.state.plugins, plugin] }));

  let done = false;
  const dom = view.dom;
  const clear = () => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    for (const type of INPUT_EVENTS) dom.removeEventListener(type, clear, true);
    // The view may be gone (editor unmounted) by the time the timer fires.
    if (view.isDestroyed) return;
    view.updateState(
      view.state.reconfigure({ plugins: view.state.plugins.filter((p) => p !== plugin) })
    );
  };
  const timer = setTimeout(clear, HIGHLIGHT_MS);
  for (const type of INPUT_EVENTS) dom.addEventListener(type, clear, true);
  return clear;
}
