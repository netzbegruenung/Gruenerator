import { type Editor as TiptapEditor } from '@tiptap/core';
import { type Node as PMNode } from 'prosemirror-model';
import { Plugin, PluginKey, type EditorState } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';

/**
 * Marks the passages a chat edit just changed. A ProseMirror plugin decoration:
 * local to this view, no transaction, no mark, nothing in the Y.Doc — other
 * collaborators never see it.
 */

const HIGHLIGHT_MS = 8000;
const MIN_LENGTH = 3;
// The server write reaches this editor through Yjs after the confirm POST returned.
const RETRY_MS = 5000;
// Input that ends the highlight: the person starts working in the document.
const INPUT_EVENTS = ['keydown', 'beforeinput', 'paste', 'cut', 'drop'] as const;

const highlightKey = new PluginKey<Found>('gruenerator-passage-highlight');

/** Emphasis only when the marked text does not end in a space (`** a **` stays). */
function unwrap(match: string, inner: string): string {
  return /\s$/.test(inner) ? match : inner;
}
function unwrapAfter(match: string, before: string, inner: string): string {
  return /\s$/.test(inner) ? match : before + inner;
}

/** A passage as the editor shows it: markdown scaffolding gone, whitespace collapsed. */
function passageLines(passage: string): string[] {
  return passage
    .split(/\n+/)
    .map((line) =>
      line
        .replace(/^\s*(?:#{1,6}\s+|>\s*|[-*+]\s+|\d+[.)]\s+)/, '')
        // Only paired markers: `snake_case` and `5*3` are text, not emphasis.
        // Each inner part is one class without its marker (linear, no ReDoS); the
        // leading boundary is captured instead of a lookbehind (Safari 15 target).
        .replace(/\*\*(?=\S)([^*]+)\*\*/g, unwrap)
        .replace(/__(?=\S)([^_]+)__/g, unwrap)
        .replace(/~~(?=\S)([^~]+)~~/g, unwrap)
        .replace(/(^|[^\w*])\*(?=[^\s*])([^*]+)\*(?![\w*])/g, unwrapAfter)
        .replace(/(^|\W)_(?=[^\s_])([^_]+)_(?!\w)/g, unwrapAfter)
        .replace(/`([^`]+)`/g, '$1')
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

interface Found {
  set: DecorationSet;
  /** Every line of every passage is in the document. */
  complete: boolean;
  any: boolean;
}

function buildDecorations(doc: PMNode, passages: readonly string[]): Found {
  const lines = passages.flatMap(passageLines);
  if (lines.length === 0) return { set: DecorationSet.empty, complete: true, any: false };
  const matched = new Set<string>();
  const decorations: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    const { text, positions } = blockText(node, pos + 1);
    for (const line of lines) {
      const at = text.indexOf(line);
      if (at === -1) continue;
      matched.add(line);
      decorations.push(
        Decoration.inline(positions[at], positions[at + line.length - 1] + 1, {
          class: 'chat-edit-highlight',
          style: 'background-color: rgba(0, 85, 56, 0.18); border-radius: 2px;',
        })
      );
    }
    return false;
  });
  return {
    set: DecorationSet.create(doc, decorations),
    complete: lines.every((l) => matched.has(l)),
    any: decorations.length > 0,
  };
}

/**
 * Highlights every passage that appears in the document; ones that do not are
 * ignored. A passage that is not there yet (the edit is still arriving through
 * Yjs) is looked for again on each document change for 5 s. The highlight ends
 * on the person's next input or 8 s after it first shows; the returned
 * function ends it at once (idempotent).
 */
export function highlightPassages(
  editor: {
    readonly _tiptapEditor: Pick<TiptapEditor, 'view' | 'registerPlugin' | 'unregisterPlugin'>;
  },
  passages: readonly string[]
): () => void {
  // Through Tiptap, not view.updateState: Tiptap owns the state and would drop a
  // plugin it does not know on its next update.
  const tiptap = editor._tiptapEditor;
  const view = tiptap.view;
  // A newer highlight replaces an older one.
  if (highlightKey.getState(view.state)) tiptap.unregisterPlugin(highlightKey);
  const first = buildDecorations(view.state.doc, passages);
  if (!first.any && passageLines(passages.join('\n')).length === 0) return () => {};

  let done = false;
  let retrying = !first.complete;
  let showTimer: ReturnType<typeof setTimeout> | undefined;
  const armShowTimer = () => {
    clearTimeout(showTimer);
    showTimer = setTimeout(clear, HIGHLIGHT_MS);
  };
  const plugin: Plugin<Found> = new Plugin<Found>({
    key: highlightKey,
    state: {
      init: () => first,
      apply: (tr, found) => {
        if (!tr.docChanged) return found;
        // Rebuilt from the passages, not mapped: y-prosemirror applies remote
        // updates by replacing the content, and mapping through that deletes
        // every decoration (live 01.12.: state said found, set was empty).
        const next = buildDecorations(tr.doc, passages);
        if (retrying && next.complete) retrying = false;
        // The timer starts when the highlight first shows.
        if (next.any && !found.any) queueMicrotask(armShowTimer);
        return next;
      },
    },
    props: {
      decorations: (state: EditorState) => highlightKey.getState(state)?.set,
    },
  });
  tiptap.registerPlugin(plugin);

  const dom = view.dom;
  function clear() {
    if (done) return;
    done = true;
    clearTimeout(showTimer);
    clearTimeout(retryTimer);
    for (const type of INPUT_EVENTS) dom.removeEventListener(type, clear, true);
    // The view may be gone (editor unmounted) by the time a timer fires.
    if (view.isDestroyed) return;
    // A newer highlight may already have replaced this one.
    if (view.state.plugins.includes(plugin)) tiptap.unregisterPlugin(highlightKey);
  }
  // Without a match inside the retry window there is nothing to show: give up.
  const retryTimer = setTimeout(() => {
    if (!highlightKey.getState(view.state)?.any) clear();
    else retrying = false;
  }, RETRY_MS);
  if (first.any) armShowTimer();
  for (const type of INPUT_EVENTS) dom.addEventListener(type, clear, true);
  return clear;
}
