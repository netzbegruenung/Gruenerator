/**
 * Markdown ⇄ site rich text, for writers that are not the editor (chat, MCP).
 *
 * Only the site's closed set (`siteRichTextExtensions`): paragraphs, headings 2 and 3, bullet
 * and ordered lists, bold, italic, underline (as `<u>…</u>`), links, hard breaks. `#` is read as
 * a level-2 heading, `####` and deeper as level 3; images, code and tables become plain text.
 * A link keeps its target only when a public page may carry it (`isSafeLinkHref`: web, mail,
 * phone), otherwise just its text. Both directions carry links and underline, so a writer that
 * reads a text and writes it back loses neither.
 *
 * Blog articles (`articleMarkdownToDoc` / `articleDocToMarkdown`) also take `> quote` and a
 * picture on its own line, `![Beschreibung](quelle)`. The source is kept as written; the API
 * resolves references such as `mediathek:<id>` before the doc is checked.
 */
import { marked, type Token, type Tokens } from 'marked';

import { type RichTextDoc, isSafeLinkHref } from '../schemas/richtext.js';
import { type ArticleDoc } from '../schemas/siteBlog.js';

/** `site`: the Website's closed set; `article`: plus quote and picture. */
type Flavour = 'site' | 'article';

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

/** A paragraph that holds nothing but one picture: `![alt](src)` on its own line. */
function lonePicture(token: Tokens.Paragraph): Tokens.Image | null {
  const parts = (token.tokens ?? []).filter(
    (part) => !(part.type === 'text' && (part as Tokens.Text).text.trim() === '')
  );
  return parts.length === 1 && parts[0]?.type === 'image' ? (parts[0] as Tokens.Image) : null;
}

function block(token: Token, flavour: Flavour): Node[] {
  switch (token.type) {
    case 'space':
      return [];
    case 'blockquote': {
      const quote = token as Tokens.Blockquote;
      const inner = quote.tokens.flatMap((child) => block(child, 'site'));
      if (flavour === 'site') return inner;
      return inner.length ? [{ type: 'blockquote', content: inner }] : [];
    }
    case 'heading': {
      const heading = token as Tokens.Heading;
      const content = inline(heading.tokens, []);
      if (!content.length) return [];
      return [{ type: 'heading', attrs: { level: heading.depth >= 3 ? 3 : 2 }, content }];
    }
    case 'list':
      return [list(token as Tokens.List)];
    case 'paragraph':
    case 'text': {
      const picture = flavour === 'article' ? lonePicture(token as Tokens.Paragraph) : null;
      if (picture) {
        return [{ type: 'image', attrs: { src: picture.href.trim(), alt: picture.text.trim() } }];
      }
      return [paragraph(inline((token as Tokens.Paragraph).tokens, []))];
    }
    default: {
      const value = (token as { text?: string }).text ?? '';
      return value.trim() ? [paragraph(text(value, []))] : [];
    }
  }
}

function toDoc(md: string, flavour: Flavour): { type: 'doc'; content: Node[] } {
  const content = marked.lexer(md).flatMap((token) => block(token, flavour));
  return { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] };
}

/** Always a valid doc of the site schema; empty input gives one empty paragraph. */
export function siteMarkdownToRichText(md: string): RichTextDoc {
  // Boundary cast: built from the closed node set above, which `RichTextDoc` describes.
  return toDoc(md, 'site') as unknown as RichTextDoc;
}

/** An article text; picture sources are kept as written and checked by the caller. */
export function articleMarkdownToDoc(md: string): ArticleDoc {
  // Boundary cast: the article node set, which `ArticleDoc` describes.
  return toDoc(md, 'article') as unknown as ArticleDoc;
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

function blocksOut(nodes: readonly Node[] | undefined): string {
  return (nodes ?? [])
    .map((node) => {
      if (node.type === 'heading') {
        return `${node.attrs?.['level'] === 3 ? '###' : '##'} ${inlineOut(node.content)}`;
      }
      if (node.type === 'bulletList' || node.type === 'orderedList') return listOut(node, 0);
      if (node.type === 'blockquote') {
        return blocksOut(node.content)
          .split('\n')
          .map((line) => (line === '' ? '>' : `> ${line}`))
          .join('\n');
      }
      if (node.type === 'image') {
        const src = node.attrs?.['src'];
        const alt = node.attrs?.['alt'];
        return typeof src === 'string' && src !== ''
          ? `![${escapeMarkdown(typeof alt === 'string' ? alt : '')}](${src})`
          : '';
      }
      return inlineOut(node.content);
    })
    .filter((part) => part.trim() !== '')
    .join('\n\n');
}

export function siteRichTextToMarkdown(doc: RichTextDoc | null | undefined): string {
  // Boundary cast: a stored doc of the closed node set.
  return blocksOut((doc as unknown as Node | null | undefined)?.content);
}

export function articleDocToMarkdown(doc: ArticleDoc | null | undefined): string {
  // Boundary cast: a stored doc of the article node set.
  return blocksOut((doc as unknown as Node | null | undefined)?.content);
}
