/**
 * What the editor does with a whole block (a top-level node): move, duplicate, delete. The block
 * is the one holding the selection; the selection stays where it was while a button outside the
 * text has the focus, so the sidebar and the phone bar act on the block the person last touched.
 */
import { Extension, type Editor } from '@tiptap/core';
import { type Node as PmNode } from '@tiptap/pm/model';
import { NodeSelection, TextSelection } from '@tiptap/pm/state';

export interface CurrentBlock {
  node: PmNode;
  /** Position before the block. */
  pos: number;
  index: number;
  count: number;
}

export function currentBlock(editor: Editor): CurrentBlock | null {
  const { selection, doc } = editor.state;
  // A selected picture or divider is the block itself; anything else sits inside one.
  if (selection instanceof NodeSelection && selection.$from.depth === 0) {
    return {
      node: selection.node,
      pos: selection.from,
      index: selection.$from.index(0),
      count: doc.childCount,
    };
  }
  const { $from } = selection;
  if ($from.depth === 0) return null;
  return {
    node: $from.node(1),
    pos: $from.before(1),
    index: $from.index(0),
    count: doc.childCount,
  };
}

/** The top-level block under a point of the screen, e.g. where a click landed. */
export function blockAtPoint(editor: Editor, left: number, top: number): CurrentBlock | null {
  const hit = editor.view.posAtCoords({ left, top });
  if (!hit) return null;
  const { doc } = editor.state;
  const $pos = doc.resolve(hit.inside >= 0 ? hit.inside : hit.pos);
  // On top level the point sits just before an atom (picture, divider) or a text block.
  const pos = $pos.depth === 0 ? $pos.pos : $pos.before(1);
  const node = $pos.depth === 0 ? $pos.nodeAfter : $pos.node(1);
  if (!node) return null;
  return { node, pos, index: doc.resolve(pos).index(0), count: doc.childCount };
}

/** Puts the cursor into the block at `pos` (or selects it, when it holds no text). */
function selectBlockAt(editor: Editor, pos: number) {
  const { doc, tr } = editor.state;
  const node = doc.nodeAt(pos);
  if (!node) return;
  const selection = node.isTextblock
    ? TextSelection.create(doc, pos + 1)
    : node.isAtom
      ? NodeSelection.create(doc, pos)
      : TextSelection.near(doc.resolve(pos + 1));
  editor.view.dispatch(tr.setSelection(selection).scrollIntoView());
  editor.view.focus();
}

export function moveBlock(editor: Editor, direction: -1 | 1): boolean {
  const block = currentBlock(editor);
  if (!block) return false;
  const target = block.index + direction;
  if (target < 0 || target >= block.count) return false;
  const { doc } = editor.state;
  const neighbour = doc.child(target);
  const { tr } = editor.state;
  const offsetInBlock = editor.state.selection.from - block.pos;
  tr.delete(block.pos, block.pos + block.node.nodeSize);
  const insertAt =
    direction === -1 ? block.pos - neighbour.nodeSize : block.pos + neighbour.nodeSize;
  tr.insert(insertAt, block.node);
  const cursor = Math.min(insertAt + offsetInBlock, insertAt + block.node.nodeSize - 1);
  tr.setSelection(
    block.node.isAtom
      ? NodeSelection.create(tr.doc, insertAt)
      : TextSelection.near(tr.doc.resolve(Math.max(insertAt + 1, cursor)))
  );
  editor.view.dispatch(tr.scrollIntoView());
  editor.view.focus();
  return true;
}

export function duplicateBlock(editor: Editor) {
  const block = currentBlock(editor);
  if (!block) return;
  const after = block.pos + block.node.nodeSize;
  editor.view.dispatch(editor.state.tr.insert(after, block.node.copy(block.node.content)));
  selectBlockAt(editor, after);
}

export function deleteBlock(editor: Editor) {
  const block = currentBlock(editor);
  if (!block) return;
  const { tr } = editor.state;
  if (block.count === 1) {
    tr.replaceWith(0, editor.state.doc.content.size, editor.schema.nodes['paragraph']!.create());
    editor.view.dispatch(tr);
    selectBlockAt(editor, 0);
    return;
  }
  tr.delete(block.pos, block.pos + block.node.nodeSize);
  editor.view.dispatch(tr);
  // The cursor goes to the block before; the first block hands it to the one that follows.
  goToBlock(editor, Math.max(0, block.index - 1));
}

/** Puts the cursor into the n-th block and shows it (outline, check list). */
export function goToBlock(editor: Editor, index: number) {
  let pos = 0;
  for (let i = 0; i < index && i < editor.state.doc.childCount; i++) {
    pos += editor.state.doc.child(i).nodeSize;
  }
  selectBlockAt(editor, pos);
}

/** Alt+↑ / Alt+↓ move the current block: the keyboard's way to drag. */
export const ArticleBlockKeys = Extension.create({
  name: 'articleBlockKeys',
  addKeyboardShortcuts() {
    return {
      'Alt-ArrowUp': () => moveBlock(this.editor, -1),
      'Alt-ArrowDown': () => moveBlock(this.editor, 1),
    };
  },
});

/**
 * Sets attributes of the block at `pos` in place (`AttrStep`). Unlike replacing the node's
 * markup this keeps a selected picture selected, so the sidebar stays on it while one types.
 */
export function setBlockAttrs(editor: Editor, pos: number, patch: Record<string, unknown>) {
  const { tr } = editor.state;
  for (const [name, value] of Object.entries(patch)) tr.setNodeAttribute(pos, name, value);
  editor.view.dispatch(tr);
}
