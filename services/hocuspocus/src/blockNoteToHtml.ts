import * as Y from 'yjs';

/**
 * A BlockNote document (its Yjs fragment) as HTML — the counterpart of
 * `injectHtmlIntoFragment` in `@gruenerator/shared/yjs`, which reads this HTML
 * back. A targeted edit from the chat sends the whole document through both, so
 * what is missing here is missing from the document afterwards.
 *
 * Safe to render: text and attribute values are escaped, and only the tags
 * below are written. Unknown elements and marks are unwrapped, their text stays.
 */
export function blockNoteToHtml(fragment: Y.XmlFragment): string {
  return blocksToHtml(childNodes(fragment));
}

type Node = Y.XmlElement | Y.XmlText;

/** What a document holds that publishing it has to refuse or warn about. */
export interface DocSignals {
  openSuggestions: boolean;
  colors: boolean;
  lists: boolean;
  media: boolean;
  mentions: boolean;
  /** A rewrite of the text detaches the comment marks of these threads. */
  openComments: boolean;
}

const SUGGESTION_NAMES = new Set(['insertion', 'deletion', 'modification']);
const LIST_SIGNAL_NAMES = new Set(['checklistitem', 'togglelistitem']);
const MEDIA_NAMES = new Set(['video', 'audio', 'file']);
/** Colour and alignment, with the values that mean "not set". */
const STYLE_DEFAULTS = {
  textColor: 'default',
  backgroundColor: 'default',
  textAlignment: 'left',
} as const;

/**
 * Read from the fragment, not from the HTML: `blockNoteToHtml` shows suggestions as if they
 * were accepted and drops colours altogether. Changes to whole nodes (block removed from the
 * side menu, heading level) are never suggestions: the editor applies them directly, because
 * y-prosemirror stores no node marks.
 */
export function docSignals(fragment: Y.XmlFragment): DocSignals {
  const signals: DocSignals = {
    openSuggestions: false,
    colors: false,
    lists: false,
    media: false,
    mentions: false,
    openComments: false,
  };

  // BlockNote's `YjsThreadStore`. Its own orphan rule: a mark counts only while its thread
  // exists and is neither resolved nor deleted. `share.has` keeps reading from creating it.
  const doc = fragment.doc;
  const threads = doc?.share.has('threads') ? doc.getMap('threads') : null;
  const isOpenThread = (threadId: unknown): boolean => {
    const thread = typeof threadId === 'string' ? threads?.get(threadId) : null;
    return thread instanceof Y.Map && !thread.get('resolved') && !thread.get('deletedAt');
  };

  const visit = (node: Node): void => {
    if (node instanceof Y.XmlText) {
      for (const { marks } of allRuns(node)) {
        for (const [mark, value] of Object.entries(marks)) {
          if (mark === 'comment' && isOpenThread((value as { threadId?: unknown }).threadId)) {
            signals.openComments = true;
          }
          if (SUGGESTION_NAMES.has(mark)) signals.openSuggestions = true;
          if (mark === 'textColor' || mark === 'backgroundColor') signals.colors = true;
        }
      }
      return;
    }
    const name = nameOf(node);
    if (SUGGESTION_NAMES.has(name)) signals.openSuggestions = true;
    if (LIST_SIGNAL_NAMES.has(name)) signals.lists = true;
    if (MEDIA_NAMES.has(name)) signals.media = true;
    if (name === 'mention') signals.mentions = true;
    for (const [key, unset] of Object.entries(STYLE_DEFAULTS)) {
      const value = attribute(node, key);
      if (value && value !== unset) signals.colors = true;
    }
    childNodes(node).forEach(visit);
  };

  childNodes(fragment).forEach(visit);
  return signals;
}

/** Mark → tag, outermost first. Links are written around all of them. */
const MARK_TAGS = [
  ['bold', 'strong'],
  ['italic', 'em'],
  ['underline', 'u'],
  ['strike', 's'],
  ['code', 'code'],
] as const;

const LIST_TAGS = new Map([
  ['bulletlistitem', 'ul'],
  ['togglelistitem', 'ul'],
  ['checklistitem', 'ul'],
  ['numberedlistitem', 'ol'],
]);

function childNodes(parent: Y.XmlFragment): Node[] {
  return parent
    .toArray()
    .filter((node): node is Node => node instanceof Y.XmlElement || node instanceof Y.XmlText);
}

/** Lowercased: Yjs prints names that way, and some stored documents carry them so. */
const nameOf = (node: Node): string =>
  node instanceof Y.XmlElement ? node.nodeName.toLowerCase() : '';

/** Attributes hold any JSON value (`checked: true`, `level: 2`), not only strings. */
function attribute(element: Y.XmlElement, key: string): string {
  const value = (element.getAttributes() as Record<string, unknown>)[key];
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
    ? String(value)
    : '';
}

const escapeText = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const escapeAttribute = (value: string): string => escapeText(value).replace(/"/g, '&quot;');

/** The address if a browser may open it: web, mail, phone or our own paths — else null. */
function safeUrl(url: unknown): string | null {
  if (typeof url !== 'string' || !url.trim()) return null;
  try {
    const { protocol } = new URL(url, 'https://relative.invalid');
    return ['http:', 'https:', 'mailto:', 'tel:'].includes(protocol) ? url.trim() : null;
  } catch {
    return null;
  }
}

function blocksToHtml(nodes: readonly Node[]): string {
  let html = '';
  let openList: string | null = null;

  const switchList = (tag: string | null, start = ''): void => {
    if (tag === openList) return;
    if (openList) html += `</${openList}>`;
    if (tag) html += `<${tag}${start}>`;
    openList = tag;
  };

  for (const node of nodes) {
    const name = nameOf(node);
    if (name === 'blockgroup') {
      switchList(null);
      html += blocksToHtml(childNodes(node as Y.XmlElement));
      continue;
    }

    // A container holds its block and, when something is indented below, a group.
    const isContainer = name === 'blockcontainer';
    const [block, ...nested] = isContainer ? childNodes(node as Y.XmlElement) : [node];
    if (!block) continue;

    const listTag = LIST_TAGS.get(nameOf(block));
    if (listTag && block instanceof Y.XmlElement) {
      const start = listTag === 'ol' ? Number(attribute(block, 'start')) : 0;
      switchList(listTag, Number.isInteger(start) && start > 1 ? ` start="${start}"` : '');
      html += `<li>${checkbox(block)}${inlineToHtml(block)}${blocksToHtml(nested)}</li>`;
    } else {
      switchList(null);
      html += blockToHtml(block) + blocksToHtml(nested);
    }
  }
  switchList(null);
  return html;
}

function checkbox(block: Y.XmlElement): string {
  if (nameOf(block) !== 'checklistitem') return '';
  return attribute(block, 'checked') === 'true'
    ? '<input type="checkbox" checked>'
    : '<input type="checkbox">';
}

function blockToHtml(block: Node): string {
  if (block instanceof Y.XmlText) return textToHtml(block);

  switch (nameOf(block)) {
    case 'heading': {
      const level = Math.min(Math.max(Number.parseInt(attribute(block, 'level'), 10) || 1, 1), 6);
      return `<h${level}>${inlineToHtml(block)}</h${level}>`;
    }
    case 'paragraph':
      return `<p>${inlineToHtml(block)}</p>`;
    case 'quote': {
      const cite = escapeText(attribute(block, 'cite'));
      const footer = cite ? `<footer>${cite}</footer>` : '';
      return `<blockquote><p>${inlineToHtml(block)}</p>${footer}</blockquote>`;
    }
    case 'infobox':
      return `<aside data-block="info-box"><p>${inlineToHtml(block)}</p></aside>`;
    case 'codeblock':
      return `<pre><code>${escapeText(plainText(block))}</code></pre>`;
    case 'divider':
      return '<hr>';
    case 'deletion':
    case 'pagebreak':
      return '';
    case 'table':
      return tableToHtml(block);
    case 'image':
    case 'file':
    case 'video':
    case 'audio':
      return mediaToHtml(block);
    default:
      return inlineToHtml(block);
  }
}

function mediaToHtml(block: Y.XmlElement): string {
  const url = safeUrl(attribute(block, 'url'));
  const name = attribute(block, 'name');
  const kind = nameOf(block);
  const caption = escapeText(attribute(block, 'caption'));
  // Marks the link paragraph so that it can be told from an ordinary one.
  const paragraphTag = kind === 'image' ? '<p>' : `<p data-media="${kind}">`;

  let media = '';
  let figureAttributes = '';
  if (url && kind === 'image') {
    media = `<img src="${escapeAttribute(url)}" alt="${escapeAttribute(name)}">`;
    const credit = attribute(block, 'credit');
    if (credit) figureAttributes += ` data-credit="${escapeAttribute(credit)}"`;
    if (attribute(block, 'wide') === 'true') figureAttributes += ' data-wide="true"';
  } else if (url) {
    media = `${paragraphTag}<a href="${escapeAttribute(url)}">${escapeText(name || url)}</a></p>`;
  } else if (name) {
    media = `${paragraphTag}${escapeText(name)}</p>`;
  }
  if (!caption && !figureAttributes) return media;
  const figcaption = caption ? `<figcaption>${caption}</figcaption>` : '';
  return `<figure${figureAttributes}>${media}${figcaption}</figure>`;
}

function tableToHtml(table: Y.XmlElement): string {
  const rows = childNodes(table).filter(
    (node): node is Y.XmlElement => nameOf(node) === 'tablerow'
  );
  const cellToHtml = (cell: Y.XmlElement): string => {
    const tag = nameOf(cell) === 'tableheader' ? 'th' : 'td';
    const spans = ['colspan', 'rowspan']
      .map((key) => [key, Number(attribute(cell, key))] as const)
      .filter(([, span]) => Number.isInteger(span) && span > 1)
      .map(([key, span]) => ` ${key}="${span}"`)
      .join('');
    const content = childNodes(cell)
      .map((node) => (node instanceof Y.XmlText ? textToHtml(node) : inlineToHtml(node)))
      .join('<br>');
    return `<${tag}${spans}>${content}</${tag}>`;
  };
  const rowsHtml = rows.map((row) => {
    const cells = childNodes(row).filter((node) => node instanceof Y.XmlElement);
    return `<tr>${cells.map(cellToHtml).join('')}</tr>`;
  });
  return `<table>${rowsHtml.join('')}</table>`;
}

function inlineToHtml(parent: Y.XmlElement): string {
  return childNodes(parent)
    .map((node) => {
      if (node instanceof Y.XmlText) return textToHtml(node);
      switch (nameOf(node)) {
        case 'hardbreak':
          return '<br>';
        case 'mention':
          return escapeText(`@${attribute(node, 'userName')}`);
        case 'deletion':
          return '';
        default:
          return inlineToHtml(node);
      }
    })
    .join('');
}

interface Run {
  text: string;
  marks: Record<string, unknown>;
}

/** Every text run; mark names without y-prosemirror's `--hash`. */
function allRuns(text: Y.XmlText): Run[] {
  return (text.toDelta() as Array<{ insert: unknown; attributes?: Record<string, unknown> }>)
    .filter((op): op is typeof op & { insert: string } => typeof op.insert === 'string')
    .map(({ insert, attributes = {} }) => ({
      text: insert,
      marks: Object.fromEntries(
        Object.entries(attributes).map(([name, value]) => [name.replace(/--.*$/, ''), value])
      ),
    }));
}

/** Text runs without what a suggestion deletes. */
function runsOf(text: Y.XmlText): Run[] {
  return allRuns(text).filter(({ marks }) => !('deletion' in marks));
}

function plainText(parent: Y.XmlElement): string {
  return childNodes(parent)
    .map((node) =>
      node instanceof Y.XmlText
        ? runsOf(node)
            .map((run) => run.text)
            .join('')
        : nameOf(node) === 'hardbreak'
          ? '\n'
          : plainText(node)
    )
    .join('');
}

/** Tags shared with the previous run stay open: `<strong>A<em>B</em></strong>`. */
function textToHtml(text: Y.XmlText): string {
  let html = '';
  let open: Array<{ tag: string; opening: string }> = [];

  const switchTo = (next: typeof open): void => {
    let shared = 0;
    while (shared < open.length && open[shared]?.opening === next[shared]?.opening) shared++;
    for (const { tag } of open.slice(shared).reverse()) html += `</${tag}>`;
    for (const { opening } of next.slice(shared)) html += opening;
    open = next;
  };

  for (const { text: content, marks } of runsOf(text)) {
    const next: typeof open = [];
    const href = safeUrl((marks.link as { href?: unknown } | null | undefined)?.href);
    if (href) next.push({ tag: 'a', opening: `<a href="${escapeAttribute(href)}">` });
    for (const [mark, tag] of MARK_TAGS) {
      if (mark in marks) next.push({ tag, opening: `<${tag}>` });
    }
    switchTo(next);
    html += escapeText(content).replace(/\n/g, '<br>');
  }
  switchTo([]);
  return html;
}
