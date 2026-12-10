/**
 * Markdown ⇄ site rich text, for writers that are not the editor (chat, MCP).
 *
 * Only the site's closed set (`siteRichTextExtensions`): paragraphs, headings 2 and 3, bullet
 * and ordered lists, bold, italic, hard breaks. `#` is read as a level-2 heading, `####` and
 * deeper as level 3; links keep their text, images, code and tables become plain text.
 * Underline has no markdown, so it is dropped on the way out and never produced on the way in.
 */
import { marked, type Token, type Tokens } from 'marked';

import { type RichTextDoc } from '../schemas/richtext.js';

interface Node {
  type: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: { type: string }[];
  content?: Node[];
}

type Mark = 'bold' | 'italic';

function text(value: string, marks: readonly Mark[]): Node[] {
  if (!value) return [];
  return [
    marks.length
      ? { type: 'text', text: value, marks: marks.map((type) => ({ type })) }
      : { type: 'text', text: value },
  ];
}

function inline(tokens: readonly Token[] | undefined, marks: readonly Mark[]): Node[] {
  const out: Node[] = [];
  for (const token of tokens ?? []) {
    switch (token.type) {
      case 'strong':
        out.push(...inline((token as Tokens.Strong).tokens, [...marks, 'bold']));
        break;
      case 'em':
        out.push(...inline((token as Tokens.Em).tokens, [...marks, 'italic']));
        break;
      case 'link':
        out.push(...inline((token as Tokens.Link).tokens, marks));
        break;
      case 'br':
        out.push({ type: 'hardBreak' });
        break;
      case 'text':
      case 'escape': {
        const inner = (token as Tokens.Text).tokens;
        out.push(
          ...(inner?.length ? inline(inner, marks) : text((token as Tokens.Text).text, marks))
        );
        break;
      }
      default:
        out.push(...text((token as { text?: string }).text ?? '', marks));
    }
  }
  return out;
}

const paragraph = (content: Node[]): Node =>
  content.length ? { type: 'paragraph', content } : { type: 'paragraph' };

function list(token: Tokens.List): Node {
  return {
    type: token.ordered ? 'orderedList' : 'bulletList',
    content: token.items.map((item) => {
      const content: Node[] = [];
      let run: Node[] = [];
      for (const child of item.tokens ?? []) {
        if (child.type === 'list') {
          if (run.length) content.push(paragraph(run));
          run = [];
          content.push(list(child as Tokens.List));
        } else {
          run.push(...inline((child as Tokens.Text).tokens ?? [child], []));
        }
      }
      if (run.length || content.length === 0) content.unshift(paragraph(run));
      return { type: 'listItem', content };
    }),
  };
}

function block(token: Token): Node[] {
  switch (token.type) {
    case 'space':
      return [];
    case 'heading': {
      const heading = token as Tokens.Heading;
      const content = inline(heading.tokens, []);
      if (!content.length) return [];
      return [{ type: 'heading', attrs: { level: heading.depth >= 3 ? 3 : 2 }, content }];
    }
    case 'list':
      return [list(token as Tokens.List)];
    case 'paragraph':
    case 'text':
      return [paragraph(inline((token as Tokens.Paragraph).tokens, []))];
    default: {
      const value = (token as { text?: string }).text ?? '';
      return value.trim() ? [paragraph(text(value, []))] : [];
    }
  }
}

/** Always a valid doc of the site schema; empty input gives one empty paragraph. */
export function siteMarkdownToRichText(md: string): RichTextDoc {
  const content = marked.lexer(md).flatMap(block);
  // Boundary cast: built from the closed node set above, which `RichTextDoc` describes.
  return {
    type: 'doc',
    content: content.length ? content : [{ type: 'paragraph' }],
  } as unknown as RichTextDoc;
}

function inlineOut(nodes: readonly Node[] | undefined): string {
  return (nodes ?? [])
    .map((node) => {
      if (node.type === 'hardBreak') return '  \n';
      if (node.type !== 'text') return '';
      const marks = new Set(node.marks?.map((mark) => mark.type));
      let value = node.text ?? '';
      if (marks.has('bold')) value = `**${value}**`;
      if (marks.has('italic')) value = `*${value}*`;
      return value;
    })
    .join('');
}

function listOut(node: Node, depth: number): string {
  const indent = '  '.repeat(depth);
  return (node.content ?? [])
    .map((item, index) => {
      const marker = node.type === 'orderedList' ? `${index + 1}.` : '-';
      const lines = (item.content ?? []).map((child, i) => {
        if (child.type === 'bulletList' || child.type === 'orderedList')
          return listOut(child, depth + 1);
        return i === 0 ? inlineOut(child.content) : `${indent}  ${inlineOut(child.content)}`;
      });
      return `${indent}${marker} ${lines.join('\n')}`;
    })
    .join('\n');
}

export function siteRichTextToMarkdown(doc: RichTextDoc | null | undefined): string {
  // Boundary cast: a stored doc of the closed node set.
  const root = doc as unknown as Node | null | undefined;
  return (root?.content ?? [])
    .map((node) => {
      if (node.type === 'heading') {
        return `${node.attrs?.['level'] === 3 ? '###' : '##'} ${inlineOut(node.content)}`;
      }
      if (node.type === 'bulletList' || node.type === 'orderedList') return listOut(node, 0);
      return inlineOut(node.content);
    })
    .filter((part) => part.trim() !== '')
    .join('\n\n');
}
