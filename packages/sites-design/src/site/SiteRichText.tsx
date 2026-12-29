/** @jsxRuntime automatic @jsxImportSource react */
import { createElement, type ReactNode } from 'react';

import {
  type ArticleDoc,
  type ArticleNode,
  isSafeLinkHref,
  isSiteImage,
  type RichTextDoc,
} from '@gruenerator/contracts';

import { siteImageAttrs } from '../model/images.js';

import { ImageCreditText, useImageCredit } from './ImageCredit.js';

/** A Website text, or a blog article's (the same set plus quote, info box, divider, picture,
 * table). */
type Doc = RichTextDoc | ArticleDoc;

type HeadingTag = 'h2' | 'h3' | 'h4' | 'h5' | 'h6';

function headingTag(level: unknown, offset: number): HeadingTag {
  const base = level === 3 ? 3 : 2;
  return `h${Math.min(base + offset, 6)}` as HeadingTag;
}

function renderText(node: ArticleNode, key: number): ReactNode {
  let out: ReactNode = node.text ?? '';
  for (const mark of node.marks ?? []) {
    if (mark.type === 'bold') out = <strong>{out}</strong>;
    else if (mark.type === 'italic') out = <em>{out}</em>;
    else if (mark.type === 'underline') out = <u>{out}</u>;
    else if (mark.type === 'link') {
      // Stored content is validated, but the public page checks again: an unsafe
      // target (javascript:, data:, relative) renders as plain text, never as href.
      const href = mark.attrs?.['href'];
      if (isSafeLinkHref(href)) {
        out = (
          <a href={href} rel="nofollow noopener">
            {out}
          </a>
        );
      }
    }
  }
  return <span key={key}>{out}</span>;
}

interface Context {
  /** Added to the heading levels. */
  offset: number;
  /** Tables rendered so far: each scroll region needs a name of its own. */
  tables: number;
}

function renderNodes(nodes: readonly ArticleNode[] | undefined, context: Context): ReactNode[] {
  return (nodes ?? []).map((node, i) => renderNode(node, i, context));
}

/** A wide table scrolls sideways; the region takes the focus so the keyboard can scroll it. */
function renderTable(node: ArticleNode, key: number, context: Context): ReactNode {
  context.tables += 1;
  const label = context.tables === 1 ? 'Tabelle' : `Tabelle ${context.tables}`;
  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- scrollable region (WCAG 2.1.1)
    <div key={key} data-table="" role="region" aria-label={label} tabIndex={0}>
      <table>
        <tbody>
          {(node.content ?? []).map((row, y) => (
            <tr key={y}>
              {(row.content ?? []).map((cell, x, cells) => {
                const Tag = cell.type === 'tableHeader' ? 'th' : 'td';
                const colSpan = Number(cell.attrs?.['colspan'] ?? 1);
                const rowSpan = Number(cell.attrs?.['rowspan'] ?? 1);
                // Only a first row of nothing but header cells heads the columns.
                const headsColumn = y === 0 && cells.every((c) => c.type === 'tableHeader');
                return (
                  <Tag
                    key={x}
                    {...(Tag === 'th' ? { scope: headsColumn ? 'col' : 'row' } : {})}
                    {...(colSpan > 1 ? { colSpan } : {})}
                    {...(rowSpan > 1 ? { rowSpan } : {})}
                  >
                    {renderNodes(cell.content, context)}
                  </Tag>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const textAttr = (node: ArticleNode, name: string): string => {
  const value = node.attrs?.[name];
  return typeof value === 'string' ? value.trim() : '';
};

function renderQuote(node: ArticleNode, key: number, children: ReactNode[]): ReactNode {
  const cite = textAttr(node, 'cite');
  if (!cite) return <blockquote key={key}>{children}</blockquote>;
  return (
    <figure key={key} data-quote="">
      <blockquote>{children}</blockquote>
      <figcaption>{`— ${cite}`}</figcaption>
    </figure>
  );
}

function renderPicture(node: ArticleNode, key: number): ReactNode {
  const src = node.attrs?.['src'];
  // Checked again like a link: only a picture a site may show reaches `src`.
  if (typeof src !== 'string' || src === '' || !isSiteImage(src)) return null;
  return <ArticlePicture key={key} node={node} src={src} />;
}

/** An Unsplash photo is credited with its photographer, in place of a typed credit. */
function ArticlePicture({ node, src }: { node: ArticleNode; src: string }) {
  const alt = node.attrs?.['alt'];
  const attrs = siteImageAttrs(src, 'inline')!;
  const owed = useImageCredit(src);
  const caption = textAttr(node, 'caption');
  const typedCredit = owed ? '' : textAttr(node, 'credit');
  const text = [caption, typedCredit].filter(Boolean).join(' · ');
  return (
    <figure {...(node.attrs?.['wide'] === true ? { 'data-wide': '' } : {})}>
      <picture className="site:contents">
        <img
          src={attrs.src}
          {...(attrs.srcSet ? { srcSet: attrs.srcSet, sizes: attrs.sizes } : {})}
          width={attrs.width}
          height={attrs.height}
          loading={attrs.loading}
          decoding="async"
          alt={typeof alt === 'string' ? alt : ''}
        />
      </picture>
      {(text || owed) && (
        <figcaption>
          {text}
          {text && owed && ' · '}
          {owed && <ImageCreditText owed={owed} />}
        </figcaption>
      )}
    </figure>
  );
}

function renderNode(node: ArticleNode, key: number, context: Context): ReactNode {
  if (node.type === 'table') return renderTable(node, key, context);
  const children = renderNodes(node.content, context);
  switch (node.type) {
    case 'text':
      return renderText(node, key);
    case 'hardBreak':
      return <br key={key} />;
    case 'paragraph':
      return <p key={key}>{children}</p>;
    case 'heading':
      return createElement(headingTag(node.attrs?.['level'], context.offset), { key }, children);
    case 'bulletList':
      return <ul key={key}>{children}</ul>;
    case 'orderedList': {
      const start = node.attrs?.['start'];
      return (
        <ol key={key} start={typeof start === 'number' ? start : 1}>
          {children}
        </ol>
      );
    }
    case 'listItem':
      return <li key={key}>{children}</li>;
    case 'blockquote':
      return renderQuote(node, key, children);
    case 'infoBox':
      return (
        <aside key={key} data-info-box="">
          {children}
        </aside>
      );
    case 'horizontalRule':
      return <hr key={key} />;
    case 'image':
      return renderPicture(node, key);
    default:
      return null;
  }
}

export function SiteRichText({
  content,
  headingOffset = 0,
  field,
  className = 'site:max-w-prose site:hyphens-auto',
}: {
  content: Doc;
  headingOffset?: 0 | 1 | 2;
  field?: string;
  className?: string;
}) {
  return (
    <div data-rich-text="" data-field={field} className={className}>
      {/* Boundary cast: the site's set is a subset of the article's. */}
      {renderNodes(content.content as ArticleNode[] | undefined, {
        offset: headingOffset,
        tables: 0,
      })}
    </div>
  );
}
