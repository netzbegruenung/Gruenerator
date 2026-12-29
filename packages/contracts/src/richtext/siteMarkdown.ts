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
 * Blog articles (`articleMarkdownToDoc` / `articleDocToMarkdown`) also take:
 * - a quote, `> …`, whose last line `> — Name, Funktion` says who said it (`cite`);
 * - an info box, `> [!info]` followed by its lines;
 * - a divider, `---`;
 * - a picture on its own line, `![Beschreibung](quelle "Bildunterschrift")`.
 * A picture's credit and width have no Markdown form; a writer keeps them from the stored text
 * (`keepPictureDetails`). The source is kept as written; the API resolves references such as
 * `mediathek:<id>` before the doc is checked.
 */
import { marked, type Token, type Tokens } from 'marked';

import { type RichTextDoc, isSafeLinkHref } from '../schemas/richtext.js';
import { type ArticleDoc, SITE_POST_EXCERPT_MAX } from '../schemas/siteBlog.js';
import { isSiteImage } from '../schemas/sites.js';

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

const sameMarks = (a: Node, b: Node): boolean =>
  JSON.stringify(a.marks ?? []) === JSON.stringify(b.marks ?? []);

/** An escaped character arrives as a token of its own; it belongs to the text around it. */
const joinText = (nodes: readonly Node[]): Node[] =>
  nodes.reduce<Node[]>((out, node) => {
    const last = out.at(-1);
    if (last?.type === 'text' && node.type === 'text' && sameMarks(last, node)) {
      out[out.length - 1] = { ...last, text: `${last.text ?? ''}${node.text ?? ''}` };
    } else out.push(node);
    return out;
  }, []);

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
  return joinText(out);
}

const paragraph = (content: Node[]): Node =>
  content.length ? { type: 'paragraph', content } : { type: 'paragraph' };

function list(token: Tokens.List): Node {
  const start = token.ordered && typeof token.start === 'number' ? token.start : 1;
  return {
    type: token.ordered ? 'orderedList' : 'bulletList',
    ...(start === 1 ? {} : { attrs: { start } }),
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

/** First line of an info box: `> [!info]` (as GitHub writes its notes). */
const INFO_MARKER = /^\s*\[!info\][ \t]*(?:\n|$)/i;

/** An info box holds paragraphs and lists; a heading in it becomes a bold paragraph. */
function asInfoBoxChild(node: Node): Node {
  if (node.type !== 'heading') return node;
  return {
    type: 'paragraph',
    content: (node.content ?? []).map((child) => ({
      ...child,
      marks: [...(child.marks ?? []), { type: 'bold' as const }],
    })),
  };
}

/** `— Name, Funktion` as a quote's last paragraph: who said it. Null when it is not one. */
function citeOf(node: Node | undefined): string | null {
  if (node?.type !== 'paragraph' || !node.content?.length) return null;
  if (node.content.some((child) => child.type !== 'text' || child.marks?.length)) return null;
  const line = node.content.map((child) => child.text ?? '').join('');
  const match = /^\s*(?:—|–|--)\s*(.+)$/.exec(line);
  return match?.[1]?.trim() || null;
}

function block(token: Token, flavour: Flavour): Node[] {
  switch (token.type) {
    case 'space':
      return [];
    case 'blockquote': {
      const quote = token as Tokens.Blockquote;
      if (flavour === 'article') {
        const info = INFO_MARKER.exec(quote.text);
        if (info) {
          const inner = marked
            .lexer(quote.text.slice(info[0].length))
            .flatMap((child) => block(child, 'site'))
            .map(asInfoBoxChild);
          return inner.length ? [{ type: 'infoBox', content: inner }] : [];
        }
      }
      const inner = quote.tokens.flatMap((child) => block(child, 'site'));
      if (flavour === 'site') return inner;
      const cite = citeOf(inner.at(-1));
      const content = cite === null ? inner : inner.slice(0, -1);
      if (!content.length) return [];
      return [{ type: 'blockquote', attrs: { cite: cite ?? '' }, content }];
    }
    case 'hr':
      return flavour === 'article' ? [{ type: 'horizontalRule' }] : [];
    case 'heading': {
      const heading = token as Tokens.Heading;
      const content = inline(heading.tokens, []);
      if (!content.length) return [];
      return [{ type: 'heading', attrs: { level: heading.depth >= 3 ? 3 : 2 }, content }];
    }
    case 'list':
      return [list(token as Tokens.List)];
    case 'table': {
      // No table node on a site: each row a paragraph, cells joined, so no text is lost.
      const table = token as Tokens.Table;
      return [table.header, ...table.rows].flatMap((row) => {
        const cells = row.map((cell) => inline(cell.tokens, [])).filter((c) => c.length);
        if (!cells.length) return [];
        return [paragraph(cells.flatMap((c, k) => (k ? [...text(' · ', []), ...c] : c)))];
      });
    }
    case 'paragraph':
    case 'text': {
      const picture = flavour === 'article' ? lonePicture(token as Tokens.Paragraph) : null;
      if (picture) {
        return [
          {
            type: 'image',
            attrs: {
              src: picture.href.trim(),
              alt: picture.text.trim(),
              caption: (picture.title ?? '').trim(),
            },
          },
        ];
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

/** Line starts that would read back as a list, heading, quote, rule or code fence. */
const escapeLineStarts = (md: string): string =>
  md
    .replace(/^([ \t]*\d{1,9})([.)])(?=\s|$)/gm, '$1\\$2')
    .replace(/^([ \t]*)([-+](?=\s|$)|-(?=-)|#{1,6}(?=\s|$)|>|~(?=~~)|=+(?=[ \t]*$))/gm, '$1\\$2');

function styled(node: Node): string {
  const marks = new Set(node.marks?.map((mark) => mark.type));
  // Blanks at the edge of a mark stay outside: `**so **` does not read back as bold.
  const raw = node.text ?? '';
  const inner = raw.trim();
  if (!inner) return raw;
  const before = raw.slice(0, raw.length - raw.trimStart().length);
  const after = raw.slice(raw.trimEnd().length);
  let value = escapeMarkdown(inner);
  if (marks.has('bold')) value = `**${value}**`;
  if (marks.has('italic')) value = `*${value}*`;
  if (marks.has('underline')) value = `<u>${value}</u>`;
  return `${before}${value}${after}`;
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

/** Columns up to which merged cells are filled with empty ones. */
const TABLE_PAD_MAX = 20;

/**
 * A pipe table. A merged cell's text stands once; the columns it covers stay empty only up to
 * `TABLE_PAD_MAX`, so the text grows with the cells that are there, not with their spans.
 */
function tableOut(node: Node): string {
  /** Per column: how many more rows a cell from above covers it. */
  const covered: number[] = [];
  let width = 0;
  const rows = (node.content ?? []).map((row) => {
    const out: string[] = [];
    const skipCovered = () => {
      while (out.length < TABLE_PAD_MAX && (covered[out.length] ?? 0) > 0) {
        covered[out.length]! -= 1;
        out.push('');
      }
    };
    for (const cell of row.content ?? []) {
      skipCovered();
      const colspan = Number(cell.attrs?.['colspan'] ?? 1);
      const below = Number(cell.attrs?.['rowspan'] ?? 1) - 1;
      const value = (cell.content ?? [])
        .map((child) => inlineOut(child.content))
        .join(' ')
        .replace(/\s*\n/g, ' ')
        .replace(/\|/g, '\\|');
      for (let dx = 0; dx === 0 || (dx < colspan && out.length < TABLE_PAD_MAX); dx += 1) {
        if (out.length < TABLE_PAD_MAX) covered[out.length] = below;
        out.push(dx ? '' : value);
      }
    }
    skipCovered();
    width = Math.max(width, out.length);
    return out;
  });
  if (!width) return '';
  const line = (cells: readonly string[], size: number) =>
    `| ${[...cells, ...Array<string>(Math.max(0, size - cells.length)).fill('')].join(' | ')} |`;
  const [head = [], ...body] = rows;
  const padded = Math.min(width, TABLE_PAD_MAX);
  return [
    line(head, width),
    line(Array<string>(width).fill('---'), width),
    ...body.map((cells) => line(cells, padded)),
  ].join('\n');
}

function listOut(node: Node, depth: number): string {
  const indent = '  '.repeat(depth);
  const start = node.attrs?.['start'];
  const first = typeof start === 'number' ? start : 1;
  return (node.content ?? [])
    .map((item, index) => {
      const marker = node.type === 'orderedList' ? `${first + index}.` : '-';
      const lines = (item.content ?? []).map((child, i) => {
        if (child.type === 'bulletList' || child.type === 'orderedList')
          return listOut(child, depth + 1);
        if (child.type !== 'paragraph' && child.type !== 'heading') {
          return `\n${blocksOut([child]).replace(/^/gm, `${indent}  `)}`;
        }
        const line = escapeLineStarts(inlineOut(child.content));
        return i === 0 ? line : `${indent}  ${line}`;
      });
      return `${indent}${marker} ${lines.join('\n')}`;
    })
    .join('\n');
}

const textAttr = (node: Node, name: string): string => {
  const value = node.attrs?.[name];
  return typeof value === 'string' ? value.trim() : '';
};

/** Every line behind `>`; an empty line as a bare `>`, so the quote stays one block. */
const quoted = (md: string): string =>
  md
    .split('\n')
    .map((line) => (line === '' ? '>' : `> ${line}`))
    .join('\n');

function blocksOut(nodes: readonly Node[] | undefined): string {
  return (nodes ?? [])
    .map((node) => {
      if (node.type === 'heading') {
        return `${node.attrs?.['level'] === 3 ? '###' : '##'} ${inlineOut(node.content)}`;
      }
      if (node.type === 'bulletList' || node.type === 'orderedList') return listOut(node, 0);
      if (node.type === 'blockquote') {
        const cite = textAttr(node, 'cite');
        return quoted(blocksOut(node.content) + (cite ? `\n\n— ${escapeMarkdown(cite)}` : ''));
      }
      if (node.type === 'infoBox') return quoted(`[!info]\n${blocksOut(node.content)}`);
      if (node.type === 'horizontalRule') return '---';
      if (node.type === 'table') return tableOut(node);
      if (node.type === 'image') {
        const src = textAttr(node, 'src');
        if (!src) return '';
        const caption = textAttr(node, 'caption');
        const title = caption ? ` "${caption.replace(/(["\\])/g, '\\$1')}"` : '';
        return `![${escapeMarkdown(textAttr(node, 'alt'))}](${src}${title})`;
      }
      return escapeLineStarts(inlineOut(node.content));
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

/**
 * The editor shows the title above the text, so a text that opens with the title as a heading
 * shows it twice. Models and documents do that often: such a first heading is dropped.
 */
export function dropTitleHeading(markdown: string, title: string): string {
  if (!title.trim()) return markdown;
  // Cut the first line by index, not by one regex over the whole text: optional runs of
  // blanks and closing #s next to each other backtrack polynomially (CodeQL js/polynomial-redos).
  const start = markdown.length - markdown.trimStart().length;
  const lineEnd = markdown.indexOf('\n', start);
  const firstLine = markdown.slice(start, lineEnd === -1 ? markdown.length : lineEnd);
  const match = /^#{1,3}[ \t]+(\S.*)$/.exec(firstLine);
  if (!match) return markdown;
  let heading = match[1]!.trim();
  while (heading.endsWith('#')) heading = heading.slice(0, -1);
  const plain = (text: string) =>
    text.replace(/[*_`]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
  if (plain(heading) !== plain(title)) return markdown;
  return lineEnd === -1 ? '' : markdown.slice(lineEnd + 1).trimStart();
}

const plainText = (nodes: readonly Node[] | undefined): string =>
  (nodes ?? [])
    .map((node) => (node.type === 'hardBreak' ? ' ' : (node.text ?? plainText(node.content))))
    .join('')
    .replace(/\s+/g, ' ')
    .trim();

/** A teaser of at most `max` characters, cut after a sentence, else at a word. */
export function shortenToExcerpt(value: string, max = SITE_POST_EXCERPT_MAX): string {
  if (value.length <= max) return value;
  const head = value.slice(0, max);
  const sentenceEnd = Math.max(
    ...['. ', '! ', '? ', '… '].map((end) => head.lastIndexOf(end)).map((i) => (i < 0 ? -1 : i + 1))
  );
  if (sentenceEnd > max / 3) return head.slice(0, sentenceEnd).trim();
  const wordEnd = head.slice(0, max - 1).lastIndexOf(' ');
  return `${head.slice(0, wordEnd > 0 ? wordEnd : max - 1).trim()}…`;
}

/**
 * A document from Docs as a blog article: the title heading dropped, pictures a site may not
 * show (`isSiteImage`) left out and counted, and the first paragraph as the teaser.
 */
export function docMarkdownToArticle(
  markdown: string,
  title: string
): { body: ArticleDoc; excerpt: string; droppedImages: number } {
  // Boundary cast: the article node set, which `ArticleDoc` describes.
  const doc = articleMarkdownToDoc(dropTitleHeading(markdown, title)) as unknown as Node;
  let droppedImages = 0;
  const keep = (nodes: readonly Node[]): Node[] =>
    nodes.flatMap((node) => {
      if (node.type === 'image') {
        const src = node.attrs?.['src'];
        if (typeof src === 'string' && src !== '' && isSiteImage(src)) return [node];
        droppedImages++;
        return [];
      }
      return node.content ? [{ ...node, content: keep(node.content) }] : [node];
    });
  const content = keep(doc.content ?? []);
  const firstParagraph = content.find(
    (node) => node.type === 'paragraph' && plainText(node.content) !== ''
  );
  return {
    body: { ...doc, content } as unknown as ArticleDoc,
    excerpt: firstParagraph ? shortenToExcerpt(plainText(firstParagraph.content)) : '',
    droppedImages,
  };
}
