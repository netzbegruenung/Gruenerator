/**
 * Tiptap extension config + server-side HTML renderer for site rich text.
 *
 * Subpath export ONLY (`@gruenerator/contracts/sites-richtext`). Never
 * re-export this module from `src/index.ts`: apps/mobile consumes the main
 * export and Metro would pull the whole tiptap dependency tree into the
 * mobile bundle. The pure-Zod schema counterpart lives in
 * `../schemas/richtext.ts`.
 */
import { mergeAttributes, Node } from '@tiptap/core';
import { Bold } from '@tiptap/extension-bold';
import { Document } from '@tiptap/extension-document';
import { HardBreak } from '@tiptap/extension-hard-break';
import { Heading } from '@tiptap/extension-heading';
import { Image } from '@tiptap/extension-image';
import { Italic } from '@tiptap/extension-italic';
import { Link } from '@tiptap/extension-link';
import { BulletList, ListItem, OrderedList } from '@tiptap/extension-list';
import { Paragraph } from '@tiptap/extension-paragraph';
import { Text } from '@tiptap/extension-text';
import { Underline } from '@tiptap/extension-underline';
import { renderToHTMLString } from '@tiptap/static-renderer/pm/html-string';

import { isSafeLinkHref, type RichTextDoc } from '../schemas/richtext.js';
import { type ArticleDoc } from '../schemas/siteBlog.js';
import { isSiteImage } from '../schemas/sites.js';

export { ClaimHighlight, siteClaimExtensions } from './claim.js';

export const siteRichTextExtensions = [
  Document,
  Paragraph,
  Text,
  HardBreak,
  Bold,
  Italic,
  Underline,
  Link.configure({
    openOnClick: false,
    autolink: true,
    linkOnPaste: true,
    defaultProtocol: 'https',
    protocols: ['mailto', 'tel'],
    // Same gate as the stored schema and the renderers, so the editor can never mint
    // (or paste) a target the public page would refuse.
    isAllowedUri: (url) => isSafeLinkHref(url),
    shouldAutoLink: (url) => isSafeLinkHref(url.includes(':') ? url : `https://${url}`),
    HTMLAttributes: { rel: 'noopener noreferrer nofollow', target: null, class: null },
  }),
  Heading.configure({ levels: [2, 3] }),
  BulletList,
  OrderedList,
  ListItem,
];

/** PM JSON → HTML for server-side rendering. Text nodes are entity-escaped by the static renderer. */
export function renderRichTextToHTMLString(doc: RichTextDoc): string {
  // Boundary cast: tiptap's JSONContent lacks `| undefined` on its optional
  // props, which exactOptionalPropertyTypes treats as incompatible.
  return renderToHTMLString({
    extensions: siteRichTextExtensions,
    content: doc as Parameters<typeof renderToHTMLString>[0]['content'],
  });
}

// ── Blog articles: the site's set plus the article's own blocks (`articleNodeSchema`) ──

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/** An attribute kept in the doc but not written as an HTML attribute by Tiptap. */
const dataOnly = <T>(fallback: T) => ({ default: fallback, renderHTML: () => ({}) });

/** A quoted passage with who said it (`cite`); holds paragraphs, headings and lists. */
const ArticleQuote = Node.create({
  name: 'blockquote',
  group: 'block',
  content: 'block+',
  defining: true,
  addAttributes: () => ({ cite: dataOnly('') }),
  parseHTML: () => [{ tag: 'blockquote' }],
  renderHTML: ({ node, HTMLAttributes }) => {
    const cite = text(node.attrs['cite']);
    const quote = ['blockquote', mergeAttributes(HTMLAttributes), 0] as const;
    return cite ? ['figure', {}, quote, ['figcaption', {}, `— ${cite}`]] : quote;
  },
});

/** A box with what readers should know at a glance; paragraphs and lists. */
export const ArticleInfoBox = Node.create({
  name: 'infoBox',
  group: 'block',
  content: '(paragraph | bulletList | orderedList)+',
  defining: true,
  parseHTML: () => [{ tag: 'aside[data-info-box]' }],
  renderHTML: ({ HTMLAttributes }) => [
    'aside',
    mergeAttributes(HTMLAttributes, { 'data-info-box': '' }),
    0,
  ],
});

/** A pause between two parts of the text. */
export const ArticleDivider = Node.create({
  name: 'horizontalRule',
  group: 'block',
  atom: true,
  selectable: true,
  parseHTML: () => [{ tag: 'hr' }],
  renderHTML: () => ['hr'],
});

/** A merged cell: kept in the doc, written to HTML only when it spans more than one. */
const span = (name: 'colspan' | 'rowspan') => ({
  default: 1,
  // No DOM types: the collab service compiles this file without them.
  parseHTML: (element: { getAttribute(name: string): string | null }) =>
    Number(element.getAttribute(name)) || 1,
  renderHTML: (attributes: Record<string, unknown>) =>
    Number(attributes[name]) > 1 ? { [name]: attributes[name] } : {},
});

const tableCellNode = (name: 'tableHeader' | 'tableCell', tag: 'th' | 'td') =>
  Node.create({
    name,
    content: 'paragraph+',
    isolating: true,
    addAttributes: () => ({ colspan: span('colspan'), rowspan: span('rowspan') }),
    parseHTML: () => [{ tag }],
    renderHTML: ({ HTMLAttributes }) => [tag, mergeAttributes(HTMLAttributes), 0],
  });

/**
 * A table as a Docs document brings it. Only the schema, no table editing: the Website shows it
 * and an editor that opens the article keeps it.
 */
const ARTICLE_TABLE = [
  Node.create({
    name: 'table',
    group: 'block',
    content: 'tableRow+',
    isolating: true,
    parseHTML: () => [{ tag: 'table' }],
    renderHTML: () => ['table', ['tbody', 0]],
  }),
  Node.create({
    name: 'tableRow',
    content: '(tableHeader | tableCell)*',
    parseHTML: () => [{ tag: 'tr' }],
    renderHTML: () => ['tr', 0],
  }),
  tableCellNode('tableHeader', 'th'),
  tableCellNode('tableCell', 'td'),
];

/**
 * A picture on its own line; only images a site may show, with a description (`alt`), an
 * optional caption and credit, and `wide` to reach past the text column.
 */
const ArticleImage = Image.configure({ inline: false, allowBase64: false }).extend({
  addAttributes() {
    return {
      src: { default: null },
      alt: { default: '' },
      caption: dataOnly(''),
      credit: dataOnly(''),
      wide: dataOnly(false),
    };
  },
  renderHTML({ node }) {
    const caption = [text(node.attrs['caption']), text(node.attrs['credit'])]
      .filter(Boolean)
      .join(' · ');
    const img = ['img', { src: text(node.attrs['src']), alt: text(node.attrs['alt']) }] as const;
    return caption ? ['figure', {}, img, ['figcaption', {}, caption]] : ['figure', {}, img];
  },
});

export const articleRichTextExtensions = [
  ...siteRichTextExtensions,
  ArticleQuote,
  ArticleInfoBox,
  ArticleDivider,
  ArticleImage,
  ...ARTICLE_TABLE,
];

/**
 * Article → HTML (RSS). Own picture paths are made absolute with `origin` (an Unsplash URL already
 * is); a picture a site may not show is left out, as the page renderer does.
 */
export function renderArticleToHTMLString(doc: ArticleDoc, origin: string): string {
  const absolute = (nodes: ArticleDoc['content']): ArticleDoc['content'] =>
    (nodes ?? []).flatMap((node) => {
      if (node.type === 'image') {
        const src = node.attrs?.['src'];
        if (typeof src !== 'string' || src === '' || !isSiteImage(src)) return [];
        return [
          { ...node, attrs: { ...node.attrs, src: src.startsWith('/') ? `${origin}${src}` : src } },
        ];
      }
      return node.content ? [{ ...node, content: absolute(node.content) ?? [] }] : [node];
    });
  // Boundary cast: tiptap's JSONContent lacks `| undefined` on its optional props.
  return renderToHTMLString({
    extensions: articleRichTextExtensions,
    content: { ...doc, content: absolute(doc.content) } as Parameters<
      typeof renderToHTMLString
    >[0]['content'],
  });
}
