/**
 * Grünerieren in the editor: the marked passage goes to the chat beside the article, with what
 * to do with it. The chat changes the article itself (`blog_artikel_schreiben`); the editor
 * reloads it after the answer. The passage is always whole blocks — the marked ones, or the
 * block with the cursor — so the model sees whole sentences.
 */
import { type ArticleNode } from '@gruenerator/contracts';
import { articleDocToMarkdown } from '@gruenerator/contracts/site-markdown';
import { type Editor } from '@tiptap/core';

export const ASSIST_ACTIONS = [
  { id: 'kuerzer', label: 'Kürzer fassen' },
  { id: 'einfacher', label: 'Einfacher formulieren' },
  { id: 'rechtschreibung', label: 'Rechtschreibung prüfen' },
] as const;

export type AssistAction = (typeof ASSIST_ACTIONS)[number]['id'];

/** Blocks a model can rewrite; a picture or divider alone has no text to work on. */
const TEXT_BLOCKS = new Set([
  'paragraph',
  'heading',
  'bulletList',
  'orderedList',
  'blockquote',
  'infoBox',
]);

/** The whole blocks the selection touches, as Markdown; null when they hold no text. */
export function markedPassage(editor: Editor): string | null {
  const { doc, selection } = editor.state;
  const { $from, $to } = selection;
  if ($from.depth === 0 && $to.depth === 0) return null;
  const from = $from.depth > 0 ? $from.before(1) : selection.from;
  const to = $to.depth > 0 ? $to.after(1) : selection.to;
  const nodes: ArticleNode[] = [];
  doc.nodesBetween(from, to, (node, pos) => {
    if (pos >= from && pos < to && TEXT_BLOCKS.has(node.type.name)) {
      nodes.push(node.toJSON() as ArticleNode);
    }
    return false;
  });
  return articleDocToMarkdown({ type: 'doc', content: nodes }).trim() || null;
}

/** The message for the chat: the task, then the passage it is about. */
export function assistPrompt(action: AssistAction, passage: string): string {
  const label = ASSIST_ACTIONS.find((entry) => entry.id === action)?.label ?? '';
  const quoted = passage
    .split('\n')
    .map((line) => (line ? `> ${line}` : '>'))
    .join('\n');
  return `${label}, nur diese Stelle im Artikel:\n\n${quoted}`;
}
