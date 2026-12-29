/**
 * The one conversion between a document's HTML and an article's text (`ArticleDoc`).
 *
 * In: what `blockNoteToHtml` (Hocuspocus) writes, though nothing about the HTML is trusted. No
 * word is dropped: an unknown element is unwrapped into paragraphs. Left out on purpose are
 * videos, audio and files, pictures from outside, unsafe link targets and own paths; lengths are not
 * checked, publishing does that (`articleDocSchema`).
 *
 * Out: the same forms, so that `injectHtmlIntoFragment` makes a document of them.
 */
import {
  type ArticleDoc,
  type ArticleNode,
  type ArticleNotice,
  articleNoticeSchema,
  emptyArticleDoc,
  isSafeLinkHref,
  isSiteImage,
  SITE_POST_CELL_SPAN_MAX,
} from '@gruenerator/contracts';
import { type CheerioAPI, load } from 'cheerio';

/** A child node of the parsed document (domhandler's `ChildNode`, which cheerio does not export). */
type DomNode = ReturnType<CheerioAPI['root']>[number]['children'][number];
type DomElement = Extract<DomNode, { attribs: unknown }>;
type Mark = NonNullable<ArticleNode['marks']>[number];
type Notices = Set<ArticleNotice>;

const isElement = (node: DomNode): node is DomElement => 'attribs' in node;

/** Elements that end the running paragraph. */
const BLOCK_TAGS = new Set(
  (
    'address article aside blockquote body center dd details div dl dt fieldset figcaption figure ' +
    'footer form h1 h2 h3 h4 h5 h6 header hr li main nav ol p pre section summary table ul'
  ).split(' ')
);

/** Never document text. */
const SKIPPED_TAGS = new Set(
  'head iframe input link meta noscript script style template'.split(' ')
);

const MARKS = new Map<string, Mark['type']>([
  ['strong', 'bold'],
  ['b', 'bold'],
  ['em', 'italic'],
  ['i', 'italic'],
  ['u', 'underline'],
]);

/** Formatting a Website has no form for: the text stays, a notice says so. */
const FLATTENED = new Set(['code', 's', 'strike', 'del']);

// ── HTML → ArticleDoc ───────────────────────────────────────────────────────

/** Elements nested deeper lose their structure: the walk below recurses once per level. */
const MAX_DEPTH = 100;

/** Replaces what lies below `MAX_DEPTH` by its texts, breaks and pictures, without recursion. */
function flattenDeep(roots: readonly DomNode[], notices: Notices): void {
  const stack: [DomNode, number][] = roots.map((node) => [node, 1]);
  for (let next = stack.pop(); next; next = stack.pop()) {
    const [node, depth] = next;
    if (!isElement(node)) continue;
    if (depth < MAX_DEPTH) {
      for (const child of node.children) stack.push([child, depth + 1]);
      continue;
    }
    const leaves: DomElement['children'] = [];
    const queue: DomElement['children'] = [...node.children].reverse();
    let boundary = false;
    for (let child = queue.pop(); child; child = queue.pop()) {
      if (child.type === 'text') {
        if (boundary) child.data = ` ${child.data}`;
        boundary = false;
        leaves.push(child);
      } else if (!isElement(child) || SKIPPED_TAGS.has(child.name)) {
        continue;
      } else if (child.attribs['data-media'] !== undefined) {
        notices.add('media');
      } else if (child.name === 'br' || child.name === 'img') {
        leaves.push(child);
      } else {
        if (BLOCK_TAGS.has(child.name)) boundary = true;
        for (let i = child.children.length - 1; i >= 0; i -= 1) queue.push(child.children[i]!);
      }
    }
    for (const leaf of leaves) leaf.parent = node;
    node.children = leaves;
  }
}

/** Inline nodes of one paragraph, and the pictures that have to stand on their own. */
interface Line {
  nodes: ArticleNode[];
  blocks: ArticleNode[];
}

const paragraph = (content: ArticleNode[]): ArticleNode =>
  content.length ? { type: 'paragraph', content } : { type: 'paragraph' };

function picture(img: DomElement, notices: Notices): ArticleNode | null {
  const src = img.attribs.src ?? '';
  // An unfinished placeholder of the editor, not a loss.
  if (!src) return null;
  if (!isSiteImage(src)) {
    notices.add('foreign_images');
    return null;
  }
  const alt = img.attribs.alt ?? '';
  if (!alt.trim()) notices.add('missing_alt');
  return { type: 'image', attrs: { src, alt, caption: '', credit: '', wide: false } };
}

const addText = (line: Line, value: string, marks: readonly Mark[]): void => {
  if (!value) return;
  const last = line.nodes.at(-1);
  const same = JSON.stringify(last?.marks ?? []) === JSON.stringify(marks);
  if (last?.type === 'text' && same) last.text = `${last.text ?? ''}${value}`;
  else
    line.nodes.push(
      marks.length
        ? { type: 'text', text: value, marks: [...marks] }
        : { type: 'text', text: value }
    );
};

function readInline(node: DomNode, marks: readonly Mark[], line: Line, notices: Notices): void {
  if (node.type === 'text') {
    // A line break of the source is layout; the document writes its own as `<br>`.
    addText(line, node.data.replace(/[\t\r\n]+/g, ' '), marks);
    return;
  }
  if (!isElement(node) || SKIPPED_TAGS.has(node.name)) return;
  if (node.name === 'br') {
    line.nodes.push({ type: 'hardBreak' });
    return;
  }
  if (node.name === 'img') {
    const image = picture(node, notices);
    if (image) line.blocks.push(image);
    return;
  }
  if (FLATTENED.has(node.name)) notices.add('code');

  let inner = marks;
  const type = MARKS.get(node.name);
  const href = node.name === 'a' ? (node.attribs.href ?? '').trim() : '';
  if (type && !marks.some((mark) => mark.type === type)) inner = [...marks, { type }];
  else if (isSafeLinkHref(href) && !marks.some((mark) => mark.type === 'link')) {
    inner = [...marks, { type: 'link', attrs: { href } }];
  }
  // A path inside the Grünerator leads nowhere on a Website.
  if (/^\/(?!\/)/.test(href)) notices.add('own_links');
  for (const child of node.children) readInline(child, inner, line, notices);
}

/** A run of inline nodes: its paragraph, if it holds any text, then its pictures in place. */
function readLine(nodes: readonly DomNode[], notices: Notices): ArticleNode[] {
  const out: ArticleNode[] = [];
  let line: Line = { nodes: [], blocks: [] };
  const flush = (): void => {
    if (line.nodes.some((node) => node.type !== 'text' || node.text?.trim())) {
      out.push(paragraph(line.nodes));
    }
    out.push(...line.blocks);
    line = { nodes: [], blocks: [] };
  };
  for (const node of nodes) {
    readInline(node, [], line, notices);
    if (line.blocks.length) flush();
  }
  flush();
  return out;
}

/** Mixed content: runs of inline nodes become paragraphs between the blocks. */
function readFlow($: CheerioAPI, nodes: readonly DomNode[], notices: Notices): ArticleNode[] {
  const out: ArticleNode[] = [];
  let run: DomNode[] = [];
  const flush = (): void => {
    out.push(...readLine(run, notices));
    run = [];
  };
  for (const node of nodes) {
    if (
      isElement(node) &&
      (BLOCK_TAGS.has(node.name) || $(node).find([...BLOCK_TAGS].join(',')).length > 0)
    ) {
      flush();
      out.push(...readBlock($, node, notices));
    } else run.push(node);
  }
  flush();
  return out;
}

function readBlock($: CheerioAPI, el: DomElement, notices: Notices): ArticleNode[] {
  if (SKIPPED_TAGS.has(el.name)) return [];
  if (el.attribs['data-media'] !== undefined) {
    notices.add('media');
    return [];
  }
  switch (el.name) {
    case 'p': {
      // An empty line of the document stays one; a paragraph of a picture alone is the picture.
      const content = readFlow($, el.children, notices);
      return content.length || $(el).find('img').length ? content : [{ type: 'paragraph' }];
    }
    case 'h1':
    case 'h2':
    case 'h3':
    case 'h4':
    case 'h5':
    case 'h6': {
      const level = el.name === 'h1' || el.name === 'h2' ? 2 : 3;
      return readFlow($, el.children, notices).map((node) =>
        node.type === 'paragraph' ? { ...node, type: 'heading', attrs: { level } } : node
      );
    }
    case 'hr':
      return [{ type: 'horizontalRule' }];
    case 'pre': {
      notices.add('code');
      const lines = $(el).text().replace(/\n$/, '').split('\n');
      const content = lines.flatMap((value, i): ArticleNode[] => [
        ...(i ? [{ type: 'hardBreak' as const }] : []),
        ...(value ? [{ type: 'text' as const, text: value }] : []),
      ]);
      return content.length ? [paragraph(content)] : [];
    }
    case 'blockquote':
      return readQuote($, el, notices);
    case 'aside':
      return toInfoBox(readFlow($, el.children, notices));
    case 'figure':
      return readFigure($, el, notices);
    case 'ul':
    case 'ol':
      return readList($, el, notices);
    case 'table':
      return readTable($, el, notices);
    default:
      return readFlow($, el.children, notices);
  }
}

function readQuote($: CheerioAPI, quote: DomElement, notices: Notices): ArticleNode[] {
  const last = quote.children.filter(isElement).at(-1);
  const footer = last?.name === 'footer' ? last : null;
  const content = readFlow(
    $,
    quote.children.filter((child) => child !== footer),
    notices
  );
  const cite = footer ? $(footer).text().replace(/\s+/g, ' ').trim() : '';
  if (!content.length && !cite) return [];
  return [
    {
      type: 'blockquote',
      attrs: { cite },
      content: content.length ? content : [{ type: 'paragraph' }],
    },
  ];
}

/** A box holds paragraphs and lists; a heading turns bold, anything else stands next to it. */
function toInfoBox(content: readonly ArticleNode[]): ArticleNode[] {
  const out: ArticleNode[] = [];
  let box: ArticleNode[] = [];
  const close = (): void => {
    if (box.length) out.push({ type: 'infoBox', content: box });
    box = [];
  };
  for (const node of content) {
    if (['paragraph', 'bulletList', 'orderedList'].includes(node.type)) box.push(node);
    else if (node.type === 'infoBox') box.push(...(node.content ?? []));
    else if (node.type === 'heading') {
      box.push(
        paragraph(
          (node.content ?? []).map((child) =>
            child.type === 'text'
              ? { ...child, marks: [...(child.marks ?? []), { type: 'bold' as const }] }
              : child
          )
        )
      );
    } else {
      close();
      out.push(node);
    }
  }
  close();
  return out;
}

/** The figure's caption, credit and width belong to its picture. */
function readFigure($: CheerioAPI, figure: DomElement, notices: Notices): ArticleNode[] {
  const captions = figure.children.filter(
    (child): child is DomElement => isElement(child) && child.name === 'figcaption'
  );
  const content = readFlow(
    $,
    figure.children.filter((child) => !(captions as DomNode[]).includes(child)),
    notices
  );
  const image = content.find((node) => node.type === 'image');
  if (!image) {
    // A film, a file or an outside picture goes with its caption; so does an empty placeholder.
    // Anything else in a figure keeps its words.
    const isMedia = $(figure).find('img, [data-media]').length > 0;
    if (isMedia || !content.length) return content.filter((node) => node.type !== 'paragraph');
    return [...content, ...captions.flatMap((c) => readFlow($, c.children, notices))];
  }
  image.attrs = {
    ...image.attrs,
    caption: captions
      .map((caption) => $(caption).text())
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim(),
    credit: figure.attribs['data-credit'] ?? '',
    wide: figure.attribs['data-wide'] === 'true',
  };
  return content;
}

function readList($: CheerioAPI, list: DomElement, notices: Notices): ArticleNode[] {
  const out: ArticleNode[] = [];
  const items: ArticleNode[] = [];
  for (const child of list.children) {
    if (isElement(child) && child.name === 'li') {
      const content = readFlow($, child.children, notices);
      if (!content.length) continue;
      if (content[0]!.type !== 'paragraph') content.unshift({ type: 'paragraph' });
      items.push({ type: 'listItem', content });
    } else out.push(...readFlow($, [child], notices));
  }
  if (items.length) {
    const type = list.name === 'ol' ? 'orderedList' : 'bulletList';
    const start = Number.parseInt(list.attribs.start ?? '', 10);
    out.push({
      type,
      ...(type === 'orderedList' && start > 1 ? { attrs: { start } } : {}),
      content: items,
    });
  }
  return out;
}

const spanOf = (value: string | undefined): number => {
  const span = Number(value);
  return Number.isInteger(span) && span > 1 ? Math.min(span, SITE_POST_CELL_SPAN_MAX) : 1;
};

/** Cells hold paragraphs only: a list in one gives its lines, a picture follows the table. */
function readTable($: CheerioAPI, table: DomElement, notices: Notices): ArticleNode[] {
  const own = (selector: string): DomElement[] =>
    $(table)
      .find(selector)
      .filter((_, el) => $(el).closest('table').is(table))
      .toArray();
  const after: ArticleNode[] = [];
  const paragraphs = (nodes: readonly ArticleNode[]): ArticleNode[] =>
    nodes.flatMap((node) => {
      if (node.type === 'paragraph') return [node];
      if (node.type === 'heading') return [paragraph(node.content ?? [])];
      if (node.content) return paragraphs(node.content);
      if (node.type === 'image') after.push(node);
      return [];
    });

  const captions = own('caption').flatMap((c) => readFlow($, c.children, notices));
  /** Rows still covered by a `rowspan` from above: such a row stays without a cell of its own. */
  let covered = 0;
  const rows = own('tr').flatMap((row): ArticleNode[] => {
    const cells = row.children
      .filter(isElement)
      .filter((cell) => cell.name === 'td' || cell.name === 'th')
      .map((cell): ArticleNode => {
        const content = paragraphs(readFlow($, cell.children, notices));
        return {
          type: cell.name === 'th' ? 'tableHeader' : 'tableCell',
          attrs: {
            colspan: spanOf(cell.attribs.colspan),
            rowspan: spanOf(cell.attribs.rowspan),
          },
          content: content.length ? content : [{ type: 'paragraph' }],
        };
      });
    const below = cells.reduce(
      (max, cell) => Math.max(max, Number(cell.attrs?.['rowspan']) - 1),
      0
    );
    const keep = cells.length > 0 || covered > 0;
    covered = Math.max(covered - 1, below);
    return keep ? [{ type: 'tableRow', content: cells }] : [];
  });
  return [
    ...captions,
    ...(rows.length ? [{ type: 'table' as const, content: rows }] : []),
    ...after,
  ];
}

const plain = (value: string): string => value.replace(/\s+/g, ' ').trim().toLowerCase();

const textOf = (node: ArticleNode): string =>
  node.type === 'hardBreak' ? ' ' : (node.text ?? (node.content ?? []).map(textOf).join(''));

export function docHtmlToArticle(
  html: string,
  title: string
): { body: ArticleDoc; notices: ArticleNotice[] } {
  const $ = load(html, null, false);
  const notices: Notices = new Set();
  const roots = $.root().contents().toArray();
  flattenDeep(roots, notices);
  const content = readFlow($, roots, notices);

  // The page shows the title above the text, so an opening heading that repeats it goes.
  const first = content.findIndex((node) => node.type !== 'paragraph' || node.content);
  if (content[first]?.type === 'heading' && plain(textOf(content[first])) === plain(title)) {
    content.splice(first, 1);
  }

  return {
    body: content.length ? { type: 'doc', content } : emptyArticleDoc(),
    notices: articleNoticeSchema.options.filter((notice) => notices.has(notice)),
  };
}

// ── ArticleDoc → HTML ───────────────────────────────────────────────────────

const escapeText = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const escapeAttribute = (value: string): string => escapeText(value).replace(/"/g, '&quot;');

const attribute = (node: ArticleNode, name: string): string => {
  const value = node.attrs?.[name];
  return typeof value === 'string' ? value : '';
};

/** Outermost first, the order the conversion back reads them in. */
const MARK_TAGS = [
  ['link', 'a'],
  ['bold', 'strong'],
  ['italic', 'em'],
  ['underline', 'u'],
] as const;

function inlineHtml(nodes: readonly ArticleNode[] | undefined): string {
  return (nodes ?? [])
    .map((node) => {
      if (node.type === 'hardBreak') return '<br>';
      let html = escapeText(node.text ?? '');
      for (const [type, tag] of [...MARK_TAGS].reverse()) {
        const mark = node.marks?.find((m) => m.type === type);
        if (!mark) continue;
        const href = mark.attrs?.['href'];
        if (type !== 'link') html = `<${tag}>${html}</${tag}>`;
        else if (isSafeLinkHref(href)) html = `<a href="${escapeAttribute(href)}">${html}</a>`;
      }
      return html;
    })
    .join('');
}

/**
 * The one run of text a quote, an info box and a cell of a document hold: paragraphs and list
 * items as lines. What cannot be a line goes to `after`, to be written behind that block.
 */
function lines(
  nodes: readonly ArticleNode[] | undefined,
  after: ArticleNode[],
  marker = ''
): string[] {
  return (nodes ?? []).flatMap((node): string[] => {
    switch (node.type) {
      case 'paragraph':
      case 'heading':
        return node.content ? [`${marker}${inlineHtml(node.content)}`] : [];
      case 'text':
      case 'hardBreak':
        return [`${marker}${inlineHtml([node])}`];
      case 'bulletList':
      case 'orderedList': {
        const start = typeof node.attrs?.['start'] === 'number' ? node.attrs['start'] : 1;
        return (node.content ?? []).flatMap((item, i) =>
          lines(item.content, after, node.type === 'orderedList' ? `${start + i}. ` : '– ')
        );
      }
      case 'image':
      case 'horizontalRule':
      case 'table':
      case 'blockquote':
      case 'infoBox':
        after.push(node);
        return [];
      default:
        return lines(node.content, after, marker);
    }
  });
}

function imageHtml(node: ArticleNode): string {
  const src = attribute(node, 'src');
  if (!src) return '';
  const img = `<img src="${escapeAttribute(src)}" alt="${escapeAttribute(attribute(node, 'alt'))}">`;
  const caption = attribute(node, 'caption');
  const credit = attribute(node, 'credit');
  const figure = [
    credit ? ` data-credit="${escapeAttribute(credit)}"` : '',
    node.attrs?.['wide'] === true ? ' data-wide="true"' : '',
  ].join('');
  if (!caption && !figure) return img;
  const figcaption = caption ? `<figcaption>${escapeText(caption)}</figcaption>` : '';
  return `<figure${figure}>${img}${figcaption}</figure>`;
}

function cellHtml(cell: ArticleNode, after: ArticleNode[]): string {
  const tag = cell.type === 'tableHeader' ? 'th' : 'td';
  const spans = ['colspan', 'rowspan']
    .map((name) => [name, Number(cell.attrs?.[name] ?? 1)] as const)
    .filter(([, span]) => span > 1)
    .map(([name, span]) => ` ${name}="${span}"`)
    .join('');
  return `<${tag}${spans}>${lines(cell.content, after).join('<br>')}</${tag}>`;
}

function blockHtml(node: ArticleNode): string {
  switch (node.type) {
    case 'paragraph':
      return `<p>${inlineHtml(node.content)}</p>`;
    case 'heading': {
      const tag = node.attrs?.['level'] === 3 ? 'h3' : 'h2';
      return `<${tag}>${inlineHtml(node.content)}</${tag}>`;
    }
    case 'bulletList':
      return `<ul>${blocksHtml(node.content)}</ul>`;
    case 'orderedList': {
      const start = node.attrs?.['start'];
      const attr = typeof start === 'number' && start > 1 ? ` start="${start}"` : '';
      return `<ol${attr}>${blocksHtml(node.content)}</ol>`;
    }
    case 'listItem': {
      const [head, ...rest] = node.content ?? [];
      const own = head?.type === 'paragraph' ? inlineHtml(head.content) : '';
      return `<li>${own}${blocksHtml(head?.type === 'paragraph' ? rest : node.content)}</li>`;
    }
    case 'blockquote':
    case 'infoBox': {
      const after: ArticleNode[] = [];
      const text = lines(node.content, after).join('<br>');
      const cite = node.type === 'blockquote' ? attribute(node, 'cite') : '';
      const footer = cite ? `<footer>${escapeText(cite)}</footer>` : '';
      const box =
        node.type === 'blockquote'
          ? `<blockquote><p>${text}</p>${footer}</blockquote>`
          : `<aside data-block="info-box"><p>${text}</p></aside>`;
      return `${text || cite ? box : ''}${blocksHtml(after)}`;
    }
    case 'horizontalRule':
      return '<hr>';
    case 'image':
      return imageHtml(node);
    case 'table': {
      const after: ArticleNode[] = [];
      const rows = (node.content ?? []).map(
        (row) => `<tr>${(row.content ?? []).map((cell) => cellHtml(cell, after)).join('')}</tr>`
      );
      return `<table>${rows.join('')}</table>${blocksHtml(after)}`;
    }
    case 'text':
    case 'hardBreak':
      return inlineHtml([node]);
    default:
      return blocksHtml(node.content);
  }
}

function blocksHtml(nodes: readonly ArticleNode[] | undefined): string {
  return (nodes ?? []).map(blockHtml).join('');
}

export function articleToDocHtml(body: ArticleDoc): string {
  return blocksHtml(body.content);
}
