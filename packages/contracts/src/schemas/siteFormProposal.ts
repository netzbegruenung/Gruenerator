import { z } from 'zod';

import { siteCardDesignSchema, siteLinksDesignSchema, type SiteFormat } from './siteFormat.js';
import { newFormatSite } from './siteFormatContent.js';
import {
  buildSitePreviewSnapshot,
  siteVariantSchema,
  type PublishedSiteSnapshot,
} from './sites.js';
import { type SupportedLocale } from './userProfile.js';

/**
 * A link page or card that does not exist yet: what the design card in the chat and the MCP
 * widget show, and what the click creates. Both sides fill the page through the functions below,
 * so the preview and the created site cannot differ. Field names travel and are stored (F0).
 */
const text = z.string().max(200);

const SOCIAL_FIELDS = [
  'instagram',
  'facebook',
  'twitter',
  'linkedin',
  'mastodon',
  'youtube',
] as const;

/** What a suggestion can fill in; the names are the tool's. */
export const siteFormFieldSchema = z.enum([
  'funktion',
  'telefon',
  'email',
  'anschrift',
  'foto',
  ...SOCIAL_FIELDS,
]);
export type SiteFormField = z.infer<typeof siteFormFieldSchema>;

/** Something the person did not write in this chat; it counts only once ticked. */
export const siteFormSuggestionSchema = z.object({
  id: z.string(),
  field: siteFormFieldSchema,
  /** For `foto` the URL a site accepts. */
  value: z.string().min(1).max(500),
  origin: z.object({
    kind: z.enum(['site', 'chat']),
    label: z.string(),
    date: z.string().optional(),
  }),
  /** Only for what is already public on a site of the person's own. */
  preselected: z.boolean(),
});
export type SiteFormSuggestion = z.infer<typeof siteFormSuggestionSchema>;

export const siteFormProposalPageSchema = z.object({
  name: text,
  tagline: text.optional(),
  phone: text.optional(),
  email: text.optional(),
  socialLinks: z.record(z.string(), z.string()).optional(),
  /** The URL a site accepts, not `mediathek:<id>`. */
  image: z.string().optional(),
  variant: siteVariantSchema.optional(),
  /** Card only. */
  intro: text.optional(),
  address: text.optional(),
  /** Link page only. */
  links: z
    .array(z.object({ title: z.string(), link: z.string() }))
    .max(6)
    .optional(),
  themes: z
    .array(z.object({ title: z.string(), text: z.string() }))
    .max(6)
    .optional(),
  live: z.boolean().optional(),
  /** The site whose articles the page shows; for the preview, creating resolves it again. */
  postsFrom: z.guid().optional(),
});
export type SiteFormProposalPage = z.infer<typeof siteFormProposalPageSchema>;

export const siteFormDesignSchema = z.union([siteLinksDesignSchema, siteCardDesignSchema]);
export type SiteFormDesign = z.infer<typeof siteFormDesignSchema>;

const DESIGNS = { links: siteLinksDesignSchema.options, card: siteCardDesignSchema.options };

export const siteFormProposalSchema = z
  .object({
    kind: z.enum(['links', 'card']),
    /** The recommended one first. */
    designs: z.array(siteFormDesignSchema).min(1).max(3),
    page: siteFormProposalPageSchema,
    suggestions: z.array(siteFormSuggestionSchema).max(12),
  })
  // „plakat“ exists in both forms, so the pair is checked, not the name.
  .refine(
    ({ kind, designs }) =>
      designs.every((design) => (DESIGNS[kind] as readonly string[]).includes(design)),
    { path: ['designs'], message: 'Dieses Design gibt es bei dieser Form nicht' }
  );
export type SiteFormProposal = z.infer<typeof siteFormProposalSchema>;
export type SiteFormKind = SiteFormProposal['kind'];

export const siteFormChoiceSchema = z.object({
  design: siteFormDesignSchema,
  suggestionIds: z.array(z.string()).max(12),
});
export type SiteFormChoice = z.infer<typeof siteFormChoiceSchema>;

/**
 * The designs to offer, `first` ahead. „Kacheln“ draws neither links nor themes, so it is not
 * offered for a page that has them.
 */
export function proposalDesigns(
  kind: SiteFormKind,
  page: SiteFormProposalPage,
  first?: SiteFormDesign
): SiteFormDesign[] {
  const hasBlocks = !!page.links?.length || !!page.themes?.length;
  const fitting = DESIGNS[kind].filter((design) => design !== 'kacheln' || !hasBlocks);
  return [...fitting].sort((a, b) => Number(b === first) - Number(a === first));
}

/** Where the page keeps a field; the ones missing here are channels in `socialLinks`. */
const PAGE_KEYS: Partial<
  Record<SiteFormField, 'tagline' | 'phone' | 'email' | 'address' | 'image'>
> = {
  funktion: 'tagline',
  telefon: 'phone',
  email: 'email',
  anschrift: 'address',
  foto: 'image',
};

export function formFieldValue(page: SiteFormProposalPage, field: SiteFormField) {
  const key = PAGE_KEYS[field];
  return key ? page[key] : page.socialLinks?.[field];
}

/** The page with the ticked suggestions; what the person said themselves always stays. */
export function applyFormSuggestions(
  page: SiteFormProposalPage,
  suggestions: readonly SiteFormSuggestion[],
  ids: readonly string[]
): SiteFormProposalPage {
  const next = { ...page };
  for (const { id, field, value } of suggestions) {
    if (!ids.includes(id) || formFieldValue(next, field)) continue;
    const key = PAGE_KEYS[field];
    if (key) next[key] = value;
    else next.socialLinks = { ...next.socialLinks, [field]: value };
  }
  return next;
}

/** The stored form of a page: only the fields of its own kind. */
export function proposalFormat(
  kind: SiteFormKind,
  design: SiteFormDesign,
  page: SiteFormProposalPage
): SiteFormat {
  if (kind === 'links') {
    return {
      kind,
      design: siteLinksDesignSchema.parse(design),
      ...(page.live === undefined ? {} : { live: page.live }),
    };
  }
  return {
    kind,
    design: siteCardDesignSchema.parse(design),
    ...(page.intro ? { intro: page.intro } : {}),
    ...(page.address ? { address: page.address } : {}),
  };
}

/** The page as it will look, for the previews. */
export function proposalSnapshot(
  proposal: Pick<SiteFormProposal, 'kind' | 'page' | 'suggestions'>,
  choice: SiteFormChoice,
  locale: SupportedLocale
): PublishedSiteSnapshot {
  const page = applyFormSuggestions(proposal.page, proposal.suggestions, choice.suggestionIds);
  let id = 0;
  const { theme, sections } = newFormatSite(
    proposalFormat(proposal.kind, choice.design, page),
    { links: page.links, themes: page.themes },
    () => `vorschau-${(id += 1)}`
  );
  return buildSitePreviewSnapshot(
    {
      site_title: page.name,
      tagline: page.tagline ?? '',
      profile_image: page.image ?? '',
      theme: page.variant ?? theme,
      contact_email: page.email ?? '',
      contact_phone: page.phone ?? '',
      social_links: page.socialLinks ?? {},
      sections,
      legal: null,
    },
    locale
  );
}
