import { randomUUID } from 'crypto';

import { isUnsplashPhotoUrl } from '@gruenerator/contracts';
import { type CheerioAPI, load } from 'cheerio';
import * as Y from 'yjs';

/** A child node of the parsed document (domhandler's `ChildNode`, which cheerio does not export). */
type DomNode = ReturnType<CheerioAPI['root']>[number]['children'][number];
type DomElement = Extract<DomNode, { attribs: unknown }>;

interface DeltaOp {
  insert: string;
  attributes?: Record<string, unknown>;
}

interface TextBlock {
  kind: 'text';
  type: 'paragraph' | 'heading' | 'bulletListItem' | 'numberedListItem' | 'checkListItem';
  attrs: Record<string, string | number | boolean>;
  delta: DeltaOp[];
  children: Block[];
}

interface TableCell {
  header: boolean;
  colspan: number;
  rowspan: number;
  delta: DeltaOp[];
}

interface ImageBlock {
  kind: 'image';
  url: string;
  name: string;
  caption: string;
  /** Set once a `<figcaption>` gave the caption; an outer figure then leaves it. */
  captioned?: boolean;
  credit: string;
  wide: boolean;
}

/** A quote or info box: inline content only. */
interface BoxBlock {
  kind: 'box';
  type: 'quote' | 'infoBox';
  delta: DeltaOp[];
  cite: string;
}

type Block =
  | TextBlock
  | ImageBlock
  | BoxBlock
  | { kind: 'divider' }
  | { kind: 'code'; code: string }
  | { kind: 'table'; rows: TableCell[][] };

/** Elements that start a block of their own; everything else is inline unless it holds one. */
const BLOCK_TAGS = new Set(
  (
    'address article aside blockquote body center dd details div dl dt fieldset figcaption figure ' +
    'footer form h1 h2 h3 h4 h5 h6 header hr li main nav ol p pre section summary table ul'
  ).split(' ')
);
const BLOCK_SELECTOR = [...BLOCK_TAGS].join(',');

/** Never document text. `input` is a checkbox marker, read by `readListItem`. */
const SKIPPED_TAGS = new Set(
  'head iframe input link meta noscript script style template title'.split(' ')
);

// Inline HTML tag → BlockNote/prosemirror mark name. Links carry { href } and
// are handled where the marks are collected.
const INLINE_MARKS = new Map([
  ['strong', 'bold'],
  ['b', 'bold'],
  ['em', 'italic'],
  ['i', 'italic'],
  ['code', 'code'],
  ['u', 'underline'],
  ['s', 'strike'],
  ['strike', 'strike'],
  ['del', 'strike'],
]);

/**
 * Injects HTML into a Yjs XmlFragment using BlockNote's XML structure:
 * blockGroup > blockContainer[id] > (heading|paragraph|…) + optional blockGroup of children.
 *
 * No visible text may be dropped: an element this converter does not know is
 * unwrapped, never skipped. Nested lists become child blocks. What a quote or
 * info box cannot hold (an image, a table) stands next to it.
 *
 * Text without a single block tag yields nothing — callers rely on it to tell
 * plain text from HTML (`parsesToBlocks`, the recovery in hocuspocus' persistence).
 *
 * Marks are written as plain mark-name keys on the block's Y.XmlText (see
 * y-prosemirror `yattr2markname`), so the editor's runtime hash suffix isn't
 * needed for a seed.
 */
export function injectHtmlIntoFragment(fragment: Y.XmlFragment, html: string): void {
  const $ = load(html, null, false);
  if ($(`${BLOCK_SELECTOR},img`).length === 0) return;

  const blocks = readFlow($, $.root().contents().toArray());
  if (blocks.length === 0) return;

  // Yjs rejects format inserts on a text that is not part of a document yet, so
  // every node is attached to its parent before it is filled.
  const group = new Y.XmlElement('blockGroup');
  fragment.push([group]);
  writeBlocks(group, blocks);
}

// ── HTML → blocks ─────────────────────────────────────────────────────────────

const isElement = (node: DomNode): node is DomElement => 'attribs' in node;

/** Mixed content: runs of inline nodes become paragraphs between the blocks. */
function readFlow($: CheerioAPI, nodes: readonly DomNode[]): Block[] {
  const blocks: Block[] = [];
  let inline: DomNode[] = [];
  const flush = (): void => {
    const delta = readInline(inline);
    inline = [];
    if (delta.length > 0) blocks.push(paragraph(delta));
  };

  for (const node of nodes) {
    if (isElement(node) && node.name === 'img') {
      const image = readImage(node);
      if (!image) continue;
      flush();
      blocks.push(image);
    } else if (
      isElement(node) &&
      (BLOCK_TAGS.has(node.name) || $(node).find(`${BLOCK_SELECTOR},img`).length > 0)
    ) {
      flush();
      blocks.push(...readBlock($, node));
    } else {
      inline.push(node);
    }
  }
  flush();
  return blocks;
}

function readBlock($: CheerioAPI, el: DomElement): Block[] {
  if (SKIPPED_TAGS.has(el.name)) return [];

  switch (el.name) {
    case 'h1':
    case 'h2':
    case 'h3':
    case 'h4':
    case 'h5':
    case 'h6': {
      const delta = readInline(el.children);
      if (delta.length === 0) return [];
      return [{ kind: 'text', type: 'heading', attrs: { level: el.name[1] }, delta, children: [] }];
    }
    case 'hr':
      return [{ kind: 'divider' }];
    case 'blockquote':
      return readQuote($, el);
    case 'aside':
      return el.attribs['data-block'] === 'info-box'
        ? toBoxes('infoBox', readFlow($, el.children))
        : readFlow($, el.children);
    case 'figure':
      return readFigure($, el);
    case 'pre': {
      const code = $(el)
        .text()
        .replace(/\u00a0/g, ' ')
        .replace(/\n$/, '');
      return code.trim() ? [{ kind: 'code', code }] : [];
    }
    case 'table':
      return readTable($, el);
    case 'ul':
    case 'ol':
      return readList($, el);
    case 'li':
      return readListItem($, el, 'bulletListItem');
    default:
      return readFlow($, el.children);
  }
}

/** A last `<footer>` is the quote's source. */
function readQuote($: CheerioAPI, quote: DomElement): Block[] {
  const last = quote.children.filter(isElement).at(-1);
  const footer = last?.name === 'footer' ? last : null;
  const content = quote.children.filter((child) => child !== footer);
  const cite = footer ? plainInline(footer.children) : '';
  // The source is a plain string, so an image in it stands next to the quote.
  const images = footer
    ? $(footer)
        .find('img')
        .toArray()
        .flatMap((img) => readImage(img) ?? [])
    : [];
  return [...toBoxes('quote', readFlow($, content), cite), ...images];
}

/**
 * The blocks inside a quote or info box as its lines: every paragraph one,
 * every list item one after a dash. An image, table or divider cannot be a
 * line and splits the box.
 */
function toBoxes(type: BoxBlock['type'], content: readonly Block[], cite = ''): Block[] {
  const blocks: Block[] = [];
  let delta: DeltaOp[] = [];
  const addLine = (line: DeltaOp[]): void => {
    if (line.length === 0) return;
    if (delta.length > 0) delta.push({ insert: '\n' });
    delta.push(...line);
  };
  const close = (): void => {
    if (delta.length > 0) blocks.push({ kind: 'box', type, delta, cite: '' });
    delta = [];
  };

  const add = (block: Block): void => {
    switch (block.kind) {
      case 'text': {
        const isItem = block.type !== 'paragraph' && block.type !== 'heading';
        const dash = isItem && block.delta.length > 0 ? [{ insert: '– ' }] : [];
        addLine([...dash, ...block.delta]);
        for (const child of block.children) add(child);
        break;
      }
      case 'code':
        // A box keeps no blank line at its ends.
        addLine(
          block.code
            .replace(/^\n+|\n+$/g, '')
            .split(/(\n)/)
            .filter(Boolean)
            .map((insert) => ({ insert }))
        );
        break;
      case 'box':
        addLine(block.delta);
        if (block.cite) addLine([{ insert: block.cite }]);
        break;
      default:
        close();
        blocks.push(block);
    }
  };
  for (const block of content) add(block);
  close();

  if (cite) {
    const box = blocks.filter((block) => block.kind === 'box').at(-1);
    if (box) box.cite = cite;
    else blocks.push({ kind: 'box', type, delta: [], cite });
  }
  return blocks;
}

/**
 * The figure's caption, credit and width belong to its first image, as far as
 * an inner figure has not set them; without an image that may be loaded, the
 * figure is read as ordinary content.
 */
function readFigure($: CheerioAPI, figure: DomElement): Block[] {
  // In document order: blocks already read, and figcaptions still unread. No
  // node is read twice, which in nested figures would take exponential time.
  const parts: Array<Block[] | DomElement> = [];
  let run: DomNode[] = [];
  for (const child of figure.children) {
    if (isElement(child) && child.name === 'figcaption') {
      parts.push(readFlow($, run), child);
      run = [];
    } else {
      run.push(child);
    }
  }
  parts.push(readFlow($, run));

  const content = parts.flatMap((part) => (Array.isArray(part) ? part : []));
  const image = content.find((block) => block.kind === 'image');
  if (!image) {
    return parts.flatMap((part) => (Array.isArray(part) ? part : readFlow($, part.children)));
  }

  image.credit ||= figure.attribs['data-credit'] ?? '';
  image.wide ||= figure.attribs['data-wide'] === 'true';

  const captions = parts.filter((part): part is DomElement => !Array.isArray(part));
  const caption = captions
    .map((el) => plainInline(el.children))
    .join(' ')
    .trim();
  if (!caption) return content;
  if (image.captioned) {
    return [...content, ...captions.flatMap((el) => readFlow($, el.children))];
  }
  image.caption = caption;
  image.captioned = true;
  return content;
}

function paragraph(delta: DeltaOp[]): TextBlock {
  return { kind: 'text', type: 'paragraph', attrs: {}, delta, children: [] };
}

function readList($: CheerioAPI, list: DomElement): Block[] {
  const type = list.name === 'ol' ? 'numberedListItem' : 'bulletListItem';
  const blocks = list.children.flatMap((child) =>
    isElement(child) && child.name === 'li' ? readListItem($, child, type) : readFlow($, [child])
  );

  // A number, not a string: BlockNote counts on from it.
  const start = Number.parseInt(list.attribs.start ?? '', 10);
  const first = blocks[0];
  if (start > 1 && first?.kind === 'text' && first.type === 'numberedListItem') {
    first.attrs.start = start;
  }
  return blocks;
}

/** The item's first paragraph is its text; whatever follows is nested below it. */
function readListItem(
  $: CheerioAPI,
  li: DomElement,
  type: 'bulletListItem' | 'numberedListItem'
): Block[] {
  const content = readFlow($, li.children);
  const first = content[0];
  if (!first) return [];

  const ownText =
    first.kind === 'text' && (first.type === 'paragraph' || first.type === 'heading')
      ? first
      : null;
  const item: TextBlock = {
    kind: 'text',
    type,
    attrs: {},
    delta: ownText?.delta ?? [],
    children: ownText ? content.slice(1) : content,
  };

  if (type === 'bulletListItem') {
    const checkbox = $(li)
      .find('input[type="checkbox"]')
      .filter((_, input) => $(input).closest('li').is(li))
      .first();
    if (checkbox.length > 0) {
      item.type = 'checkListItem';
      // A boolean: the editor draws the string 'false' as a ticked box.
      item.attrs.checked = checkbox.is('[checked]');
    }
  }
  return [item];
}

function readTable($: CheerioAPI, table: DomElement): Block[] {
  const own = (selector: string): DomElement[] =>
    $(table)
      .find(selector)
      .filter((_, el) => $(el).closest('table').is(table))
      .toArray();

  const captions = own('caption').flatMap((caption) => readFlow($, caption.children));
  const rows = own('tr')
    .map((row) =>
      row.children
        .filter(isElement)
        .filter((cell) => cell.name === 'td' || cell.name === 'th')
        .map((cell) => {
          const header = cell.name === 'th';
          // The editor draws header cells like body cells, so the header row
          // carries its emphasis as bold text.
          return {
            header,
            colspan: readSpan(cell, 'colspan'),
            rowspan: readSpan(cell, 'rowspan'),
            delta: readInline(cell.children, header ? { bold: {} } : {}),
          };
        })
    )
    .filter((cells) => cells.length > 0);
  return rows.length > 0 ? [...captions, { kind: 'table', rows }] : captions;
}

/** Every row is padded to the table's width, so a made-up span must not set it. */
const MAX_SPAN = 100;

function readSpan(cell: DomElement, name: 'colspan' | 'rowspan'): number {
  const span = Number.parseInt(cell.attribs[name] ?? '', 10);
  return span > 1 ? Math.min(span, MAX_SPAN) : 1;
}

/**
 * Only our own addresses: the same converter seeds model-written HTML, and an
 * outside URL would load a third-party image (a tracking pixel) every time the
 * document opens. Unsplash photos are the one exception.
 */
function readImage(img: DomElement): ImageBlock | null {
  const url = img.attribs.src ?? '';
  if (!/^\/(?!\/)/.test(url) && !isUnsplashPhotoUrl(url)) return null;
  return {
    kind: 'image',
    url,
    name: img.attribs.alt ?? '',
    caption: img.attribs.title ?? '',
    credit: '',
    wide: false,
  };
}

/** Inline content as a plain string, for caption and quote source. */
const plainInline = (nodes: readonly DomNode[]): string =>
  readInline(nodes)
    .map((op) => (op.insert === '\n' ? ' ' : op.insert))
    .join('');

/**
 * Inline nodes as a Yjs delta. Unknown tags are unwrapped, whitespace collapses
 * as in a browser, the edge of a block inside (a table cell with paragraphs)
 * becomes a space and `<br>` an op of its own, `\n`.
 */
function readInline(
  nodes: readonly DomNode[],
  outerMarks: Record<string, unknown> = {}
): DeltaOp[] {
  const ops: DeltaOp[] = [];

  const push = (raw: string, marks: Record<string, unknown>): void => {
    const collapsed = raw.replace(/[ \t\n\r\f\u00a0]+/g, ' ');
    const last = ops.at(-1);
    const insert = !last || /[ \n]$/.test(last.insert) ? collapsed.replace(/^ /, '') : collapsed;
    if (!insert) return;
    ops.push(Object.keys(marks).length > 0 ? { insert, attributes: marks } : { insert });
  };

  const walk = (node: DomNode, marks: Record<string, unknown>): void => {
    if (node.type === 'text') {
      push(node.data, marks);
      return;
    }
    if (!isElement(node) || SKIPPED_TAGS.has(node.name)) return;
    if (node.name === 'br') {
      const last = ops.at(-1);
      // Nor does a run start with a blank line.
      if (!last) return;
      last.insert = last.insert.replace(/ $/, '');
      if (!last.insert) ops.pop();
      ops.push({ insert: '\n' });
      return;
    }

    let inner = marks;
    const mark = INLINE_MARKS.get(node.name);
    if (mark) inner = { ...marks, [mark]: {} };
    else if (node.name === 'a' && node.attribs.href) {
      inner = { ...marks, link: { href: node.attribs.href } };
    }

    const isBlock = BLOCK_TAGS.has(node.name);
    if (isBlock) push(' ', {});
    for (const child of node.children) walk(child, inner);
    if (isBlock) push(' ', {});
  };

  for (const node of nodes) walk(node, outerMarks);

  // A browser shows no space or line break at the end of a block.
  for (let last = ops.at(-1); last; last = ops.at(-1)) {
    last.insert = last.insert.replace(/[ \n]$/, '');
    if (last.insert) break;
    ops.pop();
  }
  return ops;
}

// ── Blocks → Yjs ──────────────────────────────────────────────────────────────

function writeBlocks(group: Y.XmlElement, blocks: readonly Block[]): void {
  for (const block of blocks) {
    const container = new Y.XmlElement('blockContainer');
    container.setAttribute('id', randomUUID());
    container.setAttribute('backgroundColor', 'default');
    container.setAttribute('textAlignment', 'left');
    container.setAttribute('textColor', 'default');
    group.push([container]);

    switch (block.kind) {
      case 'text':
        writeText(container, block);
        break;
      case 'image':
        writeImage(container, block);
        break;
      case 'box':
        writeBox(container, block);
        break;
      case 'divider':
        container.push([new Y.XmlElement('divider')]);
        break;
      case 'code':
        writeCode(container, block.code);
        break;
      case 'table':
        writeTable(container, block.rows);
        break;
    }
  }
}

function writeText(container: Y.XmlElement, block: TextBlock): void {
  const node = new Y.XmlElement(block.type);
  container.push([node]);
  for (const [key, value] of Object.entries(block.attrs)) {
    // Yjs stores any JSON value; its default typing only knows strings.
    node.setAttribute(key, value as string);
  }
  node.setAttribute('backgroundColor', 'default');
  node.setAttribute('textAlignment', 'left');
  node.setAttribute('textColor', 'default');
  writeInline(node, block.delta);

  if (block.children.length > 0) {
    const children = new Y.XmlElement('blockGroup');
    container.push([children]);
    writeBlocks(children, block.children);
  }
}

/** BlockNote stores a line break as a `hardBreak` node between the text nodes. */
function writeInline(parent: Y.XmlElement, delta: DeltaOp[]): void {
  let line: DeltaOp[] = [];
  for (const op of delta) {
    if (op.insert !== '\n') {
      line.push(op);
      continue;
    }
    if (line.length > 0) writeDelta(parent, line);
    parent.push([new Y.XmlElement('hardBreak')]);
    line = [];
  }
  if (line.length > 0 || delta.length === 0) writeDelta(parent, line);
}

function writeDelta(parent: Y.XmlElement, delta: DeltaOp[]): void {
  const text = new Y.XmlText();
  parent.push([text]);
  if (delta.length > 0) text.applyDelta(delta);
}

function writeBox(container: Y.XmlElement, block: BoxBlock): void {
  const node = new Y.XmlElement(block.type);
  container.push([node]);
  if (block.type === 'quote') node.setAttribute('cite', block.cite);
  node.setAttribute('backgroundColor', 'default');
  node.setAttribute('textColor', 'default');
  writeInline(node, block.delta);
}

/** BlockNote's image block: no content, the address in `url`, the alt text as `name`. */
function writeImage(container: Y.XmlElement, block: ImageBlock): void {
  const image = new Y.XmlElement('image');
  container.push([image]);
  image.setAttribute('url', block.url);
  image.setAttribute('name', block.name);
  image.setAttribute('caption', block.caption);
  image.setAttribute('credit', block.credit);
  // Yjs stores any JSON value; its default typing only knows strings.
  image.setAttribute('wide', block.wide as unknown as string);
  image.setAttribute('backgroundColor', 'default');
  image.setAttribute('textAlignment', 'left');
}

/** BlockNote's codeBlock: plain content (no marks), `\n` for line breaks. */
function writeCode(container: Y.XmlElement, code: string): void {
  const node = new Y.XmlElement('codeBlock');
  container.push([node]);
  node.setAttribute('language', 'text');
  writeDelta(node, [{ insert: code }]);
}

/**
 * A BlockNote table: table > tableRow > (tableHeader | tableCell) >
 * tableParagraph > text — the node names of @blocknote/core's Table block. Column
 * widths are left to their schema default. Rows are padded to the widest row:
 * prosemirror-tables repairs a ragged table on load, but a seed should not
 * depend on that.
 */
function writeTable(container: Y.XmlElement, rows: readonly TableCell[][]): void {
  const table = new Y.XmlElement('table');
  container.push([table]);
  table.setAttribute('textColor', 'default');

  // Columns each row fills, with the cells that reach into it from above.
  const filled = rows.map(() => 0);
  rows.forEach((cells, index) => {
    for (const { colspan, rowspan } of cells) {
      const end = Math.min(index + rowspan, rows.length);
      for (let row = index; row < end; row++) filled[row] = (filled[row] ?? 0) + colspan;
    }
  });
  const width = Math.max(...filled);

  rows.forEach((cells, index) => {
    const row = new Y.XmlElement('tableRow');
    table.push([row]);
    const padding = Array.from({ length: width - (filled[index] ?? 0) }, () => null);
    for (const cell of [...cells, ...padding]) {
      const node = new Y.XmlElement(cell?.header ? 'tableHeader' : 'tableCell');
      row.push([node]);
      // Yjs stores any JSON value; its default typing only knows strings.
      if (cell && cell.colspan > 1) node.setAttribute('colspan', cell.colspan as unknown as string);
      const rowspan = Math.min(cell?.rowspan ?? 1, rows.length - index);
      if (rowspan > 1) node.setAttribute('rowspan', rowspan as unknown as string);
      const content = new Y.XmlElement('tableParagraph');
      node.push([content]);
      writeInline(content, cell?.delta ?? []);
    }
  });
}
