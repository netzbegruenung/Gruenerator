import { type ArticleDoc, type ArticleNode } from '@gruenerator/contracts';

/**
 * An article's text as the app's editor sees it: one block per top-level node. What a plain text
 * field can hold without losing anything (a paragraph, a heading, a quote or a list without bold,
 * italic, underline or links) is editable; a picture can be added or removed; everything else
 * stays a `locked` block that is shown as it is and edited in the web editor.
 *
 * Every block keeps the node it came from. `toArticleDoc` writes that node back unchanged unless
 * the block was edited, so a draft the app only reads leaves the server exactly as it found it.
 */
export type TextStyle = 'paragraph' | 'heading2' | 'heading3' | 'quote';

export type EditorBlock =
  | { kind: 'text'; id: string; style: TextStyle; text: string; source: ArticleNode | null }
  | { kind: 'list'; id: string; ordered: boolean; text: string; source: ArticleNode | null }
  | { kind: 'image'; id: string; src: string; alt: string; source: ArticleNode | null }
  | { kind: 'locked'; id: string; source: ArticleNode };

let nextId = 0;
const newId = () => `b${++nextId}`;

/** The text of inline content when it carries no marks; null when it does. */
function plainInline(content: readonly ArticleNode[] | undefined): string | null {
  let out = '';
  for (const node of content ?? []) {
    if (node.type === 'hardBreak') out += '\n';
    else if (node.type === 'text' && !(node.marks && node.marks.length > 0)) out += node.text ?? '';
    else return null;
  }
  return out;
}

/** List items as lines, when each holds one plain paragraph. */
function plainItems(list: ArticleNode): string | null {
  const lines: string[] = [];
  for (const item of list.content ?? []) {
    const only = item.content?.length === 1 ? item.content[0] : null;
    if (item.type !== 'listItem' || !only || only.type !== 'paragraph') return null;
    const text = plainInline(only.content);
    if (text === null || text.includes('\n')) return null;
    lines.push(text);
  }
  return lines.join('\n');
}

function fromNode(node: ArticleNode): EditorBlock {
  const id = newId();
  if (node.type === 'paragraph' || node.type === 'heading') {
    const text = plainInline(node.content);
    if (text === null) return { kind: 'locked', id, source: node };
    const style: TextStyle =
      node.type === 'paragraph'
        ? 'paragraph'
        : node.attrs?.['level'] === 3
          ? 'heading3'
          : 'heading2';
    return { kind: 'text', id, style, text, source: node };
  }
  if (node.type === 'blockquote') {
    const only = node.content?.length === 1 ? node.content[0] : null;
    const text = only?.type === 'paragraph' ? plainInline(only.content) : null;
    return text === null
      ? { kind: 'locked', id, source: node }
      : { kind: 'text', id, style: 'quote', text, source: node };
  }
  if (node.type === 'bulletList' || node.type === 'orderedList') {
    const text = plainItems(node);
    return text === null
      ? { kind: 'locked', id, source: node }
      : { kind: 'list', id, ordered: node.type === 'orderedList', text, source: node };
  }
  if (node.type === 'image' && typeof node.attrs?.['src'] === 'string') {
    const alt = node.attrs['alt'];
    return {
      kind: 'image',
      id,
      src: node.attrs['src'],
      alt: typeof alt === 'string' ? alt : '',
      source: node,
    };
  }
  return { kind: 'locked', id, source: node };
}

export function toEditorBlocks(doc: ArticleDoc): EditorBlock[] {
  const blocks = (doc.content ?? []).map(fromNode);
  return blocks.length > 0 ? blocks : [newTextBlock()];
}

export function newTextBlock(style: TextStyle = 'paragraph', text = ''): EditorBlock {
  return { kind: 'text', id: newId(), style, text, source: null };
}

export function newImageBlock(src: string): EditorBlock {
  return { kind: 'image', id: newId(), src, alt: '', source: null };
}

/** Inline nodes of a plain text: text runs, `\n` as a line break, nothing for empty text. */
function inline(text: string): ArticleNode[] | undefined {
  const out: ArticleNode[] = [];
  text.split('\n').forEach((part, i) => {
    if (i > 0) out.push({ type: 'hardBreak' });
    if (part) out.push({ type: 'text', text: part });
  });
  return out.length > 0 ? out : undefined;
}

function paragraph(text: string): ArticleNode {
  const content = inline(text);
  return content ? { type: 'paragraph', content } : { type: 'paragraph' };
}

function toNode(block: EditorBlock): ArticleNode {
  // Unchanged since it was read: written back as it came.
  if (block.kind === 'locked') return block.source;
  if (block.source) return block.source;
  if (block.kind === 'image') return { type: 'image', attrs: { src: block.src, alt: block.alt } };
  if (block.kind === 'list') {
    const items = block.text
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line): ArticleNode => ({ type: 'listItem', content: [paragraph(line)] }));
    return {
      type: block.ordered ? 'orderedList' : 'bulletList',
      content: items.length > 0 ? items : [{ type: 'listItem', content: [{ type: 'paragraph' }] }],
    };
  }
  if (block.style === 'quote') return { type: 'blockquote', content: [paragraph(block.text)] };
  if (block.style === 'paragraph') return paragraph(block.text);
  const content = inline(block.text);
  return {
    type: 'heading',
    attrs: { level: block.style === 'heading3' ? 3 : 2 },
    ...(content ? { content } : {}),
  };
}

export function toArticleDoc(blocks: readonly EditorBlock[]): ArticleDoc {
  return { type: 'doc', content: blocks.map(toNode) };
}

/** A block after an edit: it no longer matches the node it was read from. */
export function edited<B extends Exclude<EditorBlock, { kind: 'locked' }>>(
  block: B,
  change: Partial<Omit<B, 'kind' | 'id' | 'source'>>
): B {
  return { ...block, ...change, source: null };
}

/** „Überschrift“: a paragraph becomes a heading, a heading or quote a paragraph again. */
export function toggleHeading(block: EditorBlock): EditorBlock {
  if (block.kind === 'text') {
    return edited(block, { style: block.style === 'paragraph' ? 'heading2' : 'paragraph' });
  }
  if (block.kind === 'list') {
    return { kind: 'text', id: block.id, style: 'heading2', text: block.text, source: null };
  }
  return block;
}

/** „Liste“: a text becomes a bullet list (one item per line), a list a paragraph again. */
export function toggleList(block: EditorBlock): EditorBlock {
  if (block.kind === 'text') {
    return { kind: 'list', id: block.id, ordered: false, text: block.text, source: null };
  }
  if (block.kind === 'list') {
    return { kind: 'text', id: block.id, style: 'paragraph', text: block.text, source: null };
  }
  return block;
}

/** The marks of an inline run, for showing a locked block with its emphasis. */
export interface InlineRun {
  text: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  href: string | null;
}

/** A locked block's text as runs, paragraph by paragraph (list items with a bullet). */
export function lockedParagraphs(node: ArticleNode): InlineRun[][] {
  const out: InlineRun[][] = [];
  const runs = (content: readonly ArticleNode[] | undefined, prefix = ''): InlineRun[] => {
    const line: InlineRun[] = prefix
      ? [{ text: prefix, bold: false, italic: false, underline: false, href: null }]
      : [];
    for (const n of content ?? []) {
      if (n.type === 'hardBreak') {
        line.push({ text: '\n', bold: false, italic: false, underline: false, href: null });
      } else if (n.type === 'text') {
        const marks = n.marks ?? [];
        const link = marks.find((m) => m.type === 'link');
        const href = link?.attrs?.['href'];
        line.push({
          text: n.text ?? '',
          bold: marks.some((m) => m.type === 'bold'),
          italic: marks.some((m) => m.type === 'italic'),
          underline: marks.some((m) => m.type === 'underline'),
          href: typeof href === 'string' ? href : null,
        });
      }
    }
    return line;
  };
  const walk = (n: ArticleNode, prefix: string) => {
    if (n.type === 'paragraph' || n.type === 'heading') out.push(runs(n.content, prefix));
    else if (n.type === 'listItem')
      (n.content ?? []).forEach((c, i) => walk(c, i === 0 ? prefix : ''));
    else if (n.type === 'bulletList') (n.content ?? []).forEach((c) => walk(c, '• '));
    else if (n.type === 'orderedList') (n.content ?? []).forEach((c, i) => walk(c, `${i + 1}. `));
    else (n.content ?? []).forEach((c) => walk(c, prefix));
  };
  walk(node, '');
  return out;
}

/**
 * A document as a string that does not depend on key order. The server keeps the body as jsonb
 * and returns its keys sorted, so `JSON.stringify` of the same text differs before and after a
 * save; comparing those would leave every saved article looking changed.
 */
export function docKey(doc: ArticleDoc): string {
  return JSON.stringify(doc, (_key, value: unknown) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(
          Object.entries(value as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : 1))
        )
      : value
  );
}
