/**
 * The texts of a published one-pager that a translation covers, and putting translations in.
 *
 * Left in German on purpose: the person's name, the party name, legal details and the blog.
 */
import { createHash } from 'node:crypto';

import {
  type PublishedSiteSnapshot,
  type RichTextDoc,
  type SiteClaim,
  claimRuns,
} from '@gruenerator/contracts';
import {
  siteMarkdownToRichText,
  siteRichTextToMarkdown,
} from '@gruenerator/contracts/site-markdown';

import { claimParts } from './translationXml.js';

/** `rich` texts are site Markdown; in a `claim` the highlighted words are written `==so==`. */
export type SiteTextKind = 'plain' | 'claim' | 'rich';
export interface SiteText {
  key: string;
  kind: SiteTextKind;
  source: string;
}

type Block = PublishedSiteSnapshot['sections']['pages'][number]['blocks'][number];
type Translate = (kind: SiteTextKind, source: string) => string | null;

const claimSource = (claim: SiteClaim): string =>
  claimRuns(claim)
    .map((run) => (run.highlight && run.text.trim() ? `==${run.text}==` : run.text))
    .join('')
    .trim();

const claimFromSource = (source: string): SiteClaim => ({
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: claimParts(source).map((part) => ({
        type: 'text',
        text: part.text,
        ...(part.highlight ? { marks: [{ type: 'highlight' as const }] } : {}),
      })),
    },
  ],
});

/** The snapshot with every text run through `translate`; null keeps the German text. */
function mapSiteTexts(
  snapshot: PublishedSiteSnapshot,
  translate: Translate
): PublishedSiteSnapshot {
  const plain = <T extends string | undefined>(value: T): T =>
    (value?.trim() ? (translate('plain', value.trim()) ?? value) : value) as T;
  const claim = (value: SiteClaim | undefined): SiteClaim | undefined => {
    const source = value && claimSource(value);
    const text = source ? translate('claim', source) : null;
    return text ? claimFromSource(text) : value;
  };
  const rich = <T>(value: T): T => {
    const source = siteRichTextToMarkdown(value as RichTextDoc).trim();
    const text = source ? translate('rich', source) : null;
    return text ? (siteMarkdownToRichText(text) as T) : value;
  };

  const mapBlock = (block: Block): Block => {
    switch (block.type) {
      case 'hero':
        return {
          ...block,
          claim: claim(block.claim),
          claim2: claim(block.claim2),
          kicker: plain(block.kicker),
          greeting: plain(block.greeting),
          buttonLabel: plain(block.buttonLabel),
        };
      case 'about':
        return { ...block, title: plain(block.title), content: rich(block.content) };
      case 'text':
        return {
          ...block,
          title: plain(block.title),
          lead: plain(block.lead),
          content: rich(block.content),
        };
      case 'quote':
        return { ...block, text: plain(block.text), role: plain(block.role) };
      case 'callout':
      case 'chat':
        return {
          ...block,
          title: plain(block.title),
          text: plain(block.text),
          buttonLabel: plain(block.buttonLabel),
        };
      case 'highlights':
      case 'milestones':
        return {
          ...block,
          title: plain(block.title),
          items: block.items.map((item) => ({
            ...item,
            title: plain(item.title),
            text: plain(item.text),
          })),
        };
      case 'faq':
        return {
          ...block,
          title: plain(block.title),
          items: block.items.map((item) => ({
            ...item,
            title: plain(item.title),
            content: rich(item.content),
          })),
        };
      case 'themes':
        return {
          ...block,
          title: plain(block.title),
          items: block.items.map((item) => ({
            ...item,
            title: plain(item.title),
            content: rich(item.content),
          })),
        };
      case 'heroImage':
        return { ...block, title: plain(block.title), subtitle: plain(block.subtitle) };
      case 'actions':
        return {
          ...block,
          title: plain(block.title),
          items: block.items.map((item) => ({ ...item, text: plain(item.text) })),
        };
      case 'posts':
        return { ...block, title: plain(block.title), linkLabel: plain(block.linkLabel) };
      case 'socialFeed':
      case 'contact':
        return { ...block, title: plain(block.title) };
    }
  };

  const { nav, pages } = snapshot.sections;
  return {
    ...snapshot,
    tagline: plain(snapshot.tagline),
    sections: {
      ...snapshot.sections,
      ...(nav?.labels
        ? {
            nav: {
              ...nav,
              labels: Object.fromEntries(
                Object.entries(nav.labels).map(([entry, label]) => [entry, plain(label)])
              ),
            },
          }
        : {}),
      pages: pages.map((page) => ({ ...page, blocks: page.blocks.map(mapBlock) })),
    },
  };
}

const textKey = (kind: SiteTextKind, source: string): string =>
  createHash('sha256').update(`${kind}\n${source}`).digest('hex').slice(0, 24);

/** Every distinct text, in page order. */
export function collectSiteTexts(snapshot: PublishedSiteSnapshot): SiteText[] {
  const texts = new Map<string, SiteText>();
  mapSiteTexts(snapshot, (kind, source) => {
    const key = textKey(kind, source);
    if (!texts.has(key)) texts.set(key, { key, kind, source });
    return null;
  });
  return [...texts.values()];
}

export function translateSnapshot(
  snapshot: PublishedSiteSnapshot,
  translations: Readonly<Record<string, { text: string }>>
): PublishedSiteSnapshot {
  return mapSiteTexts(
    snapshot,
    (kind, source) => translations[textKey(kind, source)]?.text ?? null
  );
}

/** Stands for all texts of the Website; changes with any of them. */
export function siteTextsHash(snapshot: PublishedSiteSnapshot): string {
  const keys = collectSiteTexts(snapshot).map((text) => text.key);
  return createHash('sha256').update(keys.join()).digest('hex').slice(0, 24);
}
