/**
 * The generated content as the standard page. Shared by the editor's create flow and the API's
 * chat and MCP tools, so both build the same page from the same model output.
 */
import { z } from 'zod';

import { richTextDocFromPlainText } from './richtext.js';
import { claimFromText } from './siteClaim.js';
import { type SiteOpInput } from './siteOps.js';
import { defaultSiteBlock, isActionLink, type SiteSections } from './sites.js';
import { type WebsiteContent } from './texte.js';

export interface GeneratedSiteData {
  site_title: string;
  tagline: string;
  contact_email: string;
  sections: SiteSections;
}

/**
 * The AI writes the standard one-pager: one block of each type in the standard order, filled
 * from its content. New block types and further pages are not generated until that is decided
 * on its own.
 */
export function transformAiResponse(
  ai: WebsiteContent,
  newId: () => string = () => crypto.randomUUID()
): GeneratedSiteData {
  const claim = claimFromText(ai.hero.claim ?? '', ai.hero.claimHighlight);
  return {
    site_title: ai.hero.heading,
    tagline: ai.hero.text,
    contact_email: ai.contact.email,
    sections: {
      pages: [
        {
          id: newId(),
          slug: '',
          title: '',
          blocks: [
            { ...defaultSiteBlock('hero', newId), ...(claim ? { claim } : {}) },
            {
              ...defaultSiteBlock('about', newId),
              title: ai.about.title || 'Wer ich bin',
              content: richTextDocFromPlainText(ai.about.content),
            },
            {
              ...defaultSiteBlock('heroImage', newId),
              imageUrl: ai.hero_image.imageUrl || '',
              title: ai.hero_image.title,
              subtitle: ai.hero_image.subtitle,
            },
            {
              ...defaultSiteBlock('themes', newId),
              items: ai.themes.map((t) => ({
                id: newId(),
                imageUrl: t.imageUrl || '',
                title: t.title,
                content: richTextDocFromPlainText(t.content),
              })),
            },
            {
              ...defaultSiteBlock('actions', newId),
              items: ai.actions.map((a) => ({
                id: newId(),
                imageUrl: a.imageUrl || '',
                text: a.text,
                link: a.link,
              })),
            },
            defaultSiteBlock('socialFeed', newId),
            {
              ...defaultSiteBlock('contact', newId),
              title: ai.contact.title,
              backgroundImageUrl: ai.contact.backgroundImageUrl || '',
            },
          ],
        },
      ],
    },
  };
}

/** Plain model text as markdown that reads back as the same text (no accidental emphasis). */
function plainToMarkdown(text: string): string {
  return text
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim().replace(/([\\`*_[\]#<>|])/g, '\\$1'))
    .filter(Boolean)
    .join('\n\n');
}

/** The address only if `set_page` would take it (same check as `contact_email` there). */
const siteEmail = z.string().email().max(254);
const emailOrEmpty = (value: string): string =>
  siteEmail.safeParse(value.trim()).success ? value.trim() : '';

/**
 * The generated content as one operation list that rebuilds an existing site's home page: the
 * page emptied down to its profile, the site fields and the claim set, then the standard blocks
 * added in order. Further pages stay. Runs through the one write path (`applySiteOps`), so an open
 * editor sees it and it is all or nothing like every other change.
 */
export function generatedSiteOps(
  ai: WebsiteContent,
  home: { page: string; pageRev: string; fieldsRev: string; hero: { id: string; rev: string } }
): SiteOpInput[] {
  const contactEmail = emailOrEmpty(ai.contact.email);
  return [
    { op: 'reset_page', page: home.page, rev: home.pageRev },
    {
      op: 'set_page',
      rev: home.fieldsRev,
      site_title: ai.hero.heading,
      tagline: ai.hero.text,
      ...(contactEmail ? { contact_email: contactEmail } : {}),
    },
    {
      op: 'set_block',
      block: home.hero.id,
      rev: home.hero.rev,
      claim: ai.hero.claim ?? '',
      ...(ai.hero.claimHighlight ? { claim_highlight: ai.hero.claimHighlight } : {}),
    },
    {
      op: 'add_block',
      type: 'about',
      page: home.page,
      title: ai.about.title || 'Wer ich bin',
      text: plainToMarkdown(ai.about.content),
    },
    {
      op: 'add_block',
      type: 'heroImage',
      page: home.page,
      title: ai.hero_image.title,
      subtitle: ai.hero_image.subtitle,
      ...(ai.hero_image.imageUrl ? { image: ai.hero_image.imageUrl } : {}),
    },
    {
      op: 'add_block',
      type: 'themes',
      page: home.page,
      items: ai.themes.map((theme) => ({
        title: theme.title,
        text: plainToMarkdown(theme.content),
        ...(theme.imageUrl ? { image: theme.imageUrl } : {}),
      })),
    },
    {
      op: 'add_block',
      type: 'actions',
      page: home.page,
      items: ai.actions.map((action) => ({
        title: action.text,
        ...(isActionLink(action.link) ? { link: action.link } : {}),
        ...(action.imageUrl ? { image: action.imageUrl } : {}),
      })),
    },
    { op: 'add_block', type: 'socialFeed', page: home.page },
    {
      op: 'add_block',
      type: 'contact',
      page: home.page,
      title: ai.contact.title,
      ...(ai.contact.backgroundImageUrl ? { image: ai.contact.backgroundImageUrl } : {}),
    },
  ];
}
