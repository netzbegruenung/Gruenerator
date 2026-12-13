/**
 * Markdown ⇄ site rich text, for writers that are not the editor (chat, MCP).
 *
 * Only the site's closed set (`siteRichTextExtensions`): paragraphs, headings 2 and 3, bullet
 * and ordered lists, bold, italic, underline (as `<u>…</u>`), links, hard breaks. `#` is read as
 * a level-2 heading, `####` and deeper as level 3; images, code and tables become plain text.
 * A link keeps its target only when a public page may carry it (`isSafeLinkHref`: web, mail,
 * phone), otherwise just its text. Both directions carry links and underline, so a writer that
 * reads a text and writes it back loses neither.
 */
import { marked, type Token, type Tokens } from 'marked';

import { isSafeLinkHref, type RichTextDoc } from '../schemas/richtext.js';

interface Mark {
  type: 'bold' | 'italic' | 'underline' | 'link';
  attrs?: { href: string };
}

interface Node {
  type: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: Mark[];
  content?: Node[];
}

function text(value: string, marks: readonly Mark[]): Node[] {
  if (!value) return [];
  return [
    marks.length ? { type: 'text', text: value, marks: [...marks] } : { type: 'text', text: value },
  ];
}

const UNDERLINE_OPEN = /^<u>$/i;
const UNDERLINE_CLOSE = /^<\/u>$/i;

function inline(tokens: readonly Token[] | undefined, outer: readonly Mark[]): Node[] {
  const out: Node[] = [];
  // `<u>` and `</u>` arrive as separate html tokens around the underlined run.
  let underline = false;
  const marksNow = (): Mark[] =>
    underline && !outer.some((mark) => mark.type === 'underline')
      ? [...outer, { type: 'underline' }]
      : [...outer];
  for (const token of tokens ?? []) {
    const marks = marksNow();
    switch (token.type) {
      case 'html': {
        const tag = (token as Tokens.HTML).text.trim();
        if (UNDERLINE_OPEN.test(tag)) underline = true;
        else if (UNDERLINE_CLOSE.test(tag)) underline = false;
        break;
      }
      case 'strong':
        out.push(...inline((token as Tokens.Strong).tokens, [...marks, { type: 'bold' }]));
        break;
      case 'em':
        out.push(...inline((token as Tokens.Em).tokens, [...marks, { type: 'italic' }]));
        break;
      case 'link': {
        const link = token as Tokens.Link;
        const href = link.href.trim();
        out.push(
          ...inline(
            link.tokens,
            isSafeLinkHref(href) ? [...marks, { type: 'link', attrs: { href } }] : marks
          )
        );
        break;
      }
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

const hrefOf = (node: Node): string | null => {
  const href = node.marks?.find((mark) => mark.type === 'link')?.attrs?.href;
  return typeof href === 'string' && isSafeLinkHref(href) ? href : null;
};

/** Characters that would read back as markup; escaped so a text survives read and write. */
const escapeMarkdown = (value: string): string => value.replace(/([\\`*_[\]<])/g, '\\$1');

function styled(node: Node): string {
  const marks = new Set(node.marks?.map((mark) => mark.type));
  let value = escapeMarkdown(node.text ?? '');
  if (marks.has('bold')) value = `**${value}**`;
  if (marks.has('italic')) value = `*${value}*`;
  if (marks.has('underline')) value = `<u>${value}</u>`;
  return value;
}

/** Neighbouring text nodes with the same link target form one `[…](…)`. */
function inlineOut(nodes: readonly Node[] | undefined): string {
  let out = '';
  let run = '';
  let runHref: string | null = null;
  const flush = () => {
    if (runHref !== null) out += `[${run}](${runHref})`;
    run = '';
    runHref = null;
  };
  for (const node of nodes ?? []) {
    if (node.type === 'hardBreak') {
      flush();
      out += '  \n';
      continue;
    }
    if (node.type !== 'text') continue;
    const href = hrefOf(node);
    if (href !== runHref) flush();
    if (href === null) out += styled(node);
    else {
      runHref = href;
      run += styled(node);
    }
  }
  flush();
  return out;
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
