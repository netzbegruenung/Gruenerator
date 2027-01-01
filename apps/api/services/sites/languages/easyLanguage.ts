/**
 * Writes the draft of a Website's page in Leichter Sprache with the same checked chain the chat
 * uses. The draft goes online only when a person releases it.
 */
import {
  claimText,
  type PublishedSiteSnapshot,
  SITE_EASY_LANGUAGE,
  type SiteEasyCheck,
} from '@gruenerator/contracts';
import { siteRichTextToMarkdown } from '@gruenerator/contracts/site-markdown';
import { and, eq } from 'drizzle-orm';

import { siteLanguageVersions } from '../../../database/schema/sites.js';
import { getDrizzleInstance } from '../../../database/services/DrizzleService.js';

import { publishedSnapshot } from './languageVersions.js';
import { siteTextsHash } from './siteTexts.js';

type Block = PublishedSiteSnapshot['sections']['pages'][number]['blocks'][number];

/** Turns German text into Leichte Sprache and checks it; null when no text came back. */
export type EasyLanguageTransfer = (
  original: string,
  requestId: string
) => Promise<{ text: string; check: SiteEasyCheck | null } | null>;

/** Headings inside a section sit below the section's own. */
const deeper = (markdown: string): string => markdown.replace(/^(#{2,3}) /gm, '$1# ');

const section = (title: string | undefined, ...parts: (string | undefined)[]): string => {
  const body = parts.filter((part) => part?.trim()).join('\n\n');
  if (!body) return '';
  return title?.trim() ? `## ${title.trim()}\n\n${body}` : body;
};

function blockMarkdown(block: Block): string {
  switch (block.type) {
    case 'hero':
      return section(undefined, claimText(block.claim), claimText(block.claim2));
    case 'about':
      return section(block.title, deeper(siteRichTextToMarkdown(block.content)));
    case 'text':
      return section(block.title, block.lead, deeper(siteRichTextToMarkdown(block.content)));
    case 'quote':
      return section(
        undefined,
        block.text && `„${block.text}“`,
        [block.author, block.role].filter(Boolean).join(', ')
      );
    case 'callout':
      return section(block.title, block.text);
    case 'heroImage':
      return section(block.title, block.subtitle);
    case 'highlights':
    case 'milestones':
      return section(
        block.title,
        ...block.items.map((item) => `### ${item.title}\n\n${item.text}`)
      );
    case 'themes':
    case 'faq':
      return section(
        block.title,
        ...block.items.map(
          (item) => `### ${item.title}\n\n${deeper(siteRichTextToMarkdown(item.content))}`
        )
      );
    case 'actions':
      return section(block.title, block.items.map((item) => `- ${item.text}`).join('\n'));
    // Lists, forms and feeds without a text of their own.
    case 'posts':
    case 'chat':
    case 'socialFeed':
    case 'contact':
      return '';
  }
}

export function easyLanguageSource(snapshot: PublishedSiteSnapshot): string {
  return [
    `# ${snapshot.site_title}`,
    snapshot.tagline,
    ...snapshot.sections.pages.flatMap((page) => page.blocks.map(blockMarkdown)),
  ]
    .filter((part) => part?.trim())
    .join('\n\n');
}

export async function writeEasyLanguageDraft(
  siteId: string,
  transfer: EasyLanguageTransfer
): Promise<void> {
  const snapshot = await publishedSnapshot(siteId);
  if (!snapshot) throw new Error('Published Website missing');
  const draft = await transfer(easyLanguageSource(snapshot), `site-easy-${siteId}`);
  if (!draft?.text) throw new Error('No easy-language text came back');
  await getDrizzleInstance()
    .update(siteLanguageVersions)
    .set({
      draft_text: draft.text,
      draft_check: draft.check,
      source_hash: siteTextsHash(snapshot),
    })
    .where(
      and(
        eq(siteLanguageVersions.site_id, siteId),
        eq(siteLanguageVersions.language, SITE_EASY_LANGUAGE)
      )
    );
}
