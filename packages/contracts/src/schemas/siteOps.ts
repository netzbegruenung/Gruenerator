/**
 * Changes to a site draft as a list of operations, addressed by block and card id.
 *
 * One write path for every writer that is not the editor itself (chat, MCP): the operations go to
 * Hocuspocus, which applies them to the live Y.Doc (`applySiteOps` in `richtext/siteDoc.ts`), so
 * an open editor shows them at once and the next publish carries them. Writing `sections` into the
 * row instead is invisible to the editor and overwritten by the next publish.
 *
 * Texts are markdown in the site's closed set (paragraphs, `##`/`###`, lists, bold, italic).
 * Images and links follow the publish rules already here, so nothing fails only at publish.
 * `rev` is the block's (or the page's) revision from the last read: an operation that would
 * overwrite content carries it, and a changed revision refuses the whole list.
 */
import { z } from 'zod';

import {
  isActionLink,
  isSiteImage,
  SITE_ACTION_TEXT_MAX,
  SITE_BLOCKS_MAX,
  SITE_FAQ_MAX,
  SITE_PAGE_SLUG_MAX,
  SITE_PAGE_TITLE_MAX,
  SITE_PAGES_MAX,
  SITE_PHONE_MAX,
  SITE_SECTION_TITLE_MAX,
  SITE_TAGLINE_MAX,
  SITE_TITLE_MAX,
  SITE_URL_MAX,
  siteBlockBackgroundSchema,
  siteHeaderStyleSchema,
  siteCardColumnsSchema,
  siteHeroLayoutSchema,
  siteImagePositionSchema,
  siteIdSchema,
  sitePageTemplateIdSchema,
  siteVariantSchema,
} from './sites.js';

/** Markdown longer than this is refused before conversion; the block's own limit applies after. */
export const SITE_OP_TEXT_MAX = 6000;
export const SITE_OPS_MAX = 20;

/** The `rev` a read reports for the page fields. */
export const SITE_PAGE_REV_KEY = 'page';

const rev = z.string().regex(/^[0-9a-f]{8}$/, 'rev aus dem letzten Lesen übernehmen');
const markdown = z.string().max(SITE_OP_TEXT_MAX);
const image = z
  .string()
  .max(SITE_URL_MAX)
  .refine(isSiteImage, 'Bild muss aus der Mediathek oder den Stockbildern stammen');
const link = z
  .string()
  .max(SITE_URL_MAX)
  .refine(
    isActionLink,
    'Link muss mit https:// oder mailto: beginnen, ein #anker sein oder page:<Seiten-Id>'
  );

export const siteAddableBlockTypeSchema = z.enum([
  'about',
  'text',
  'quote',
  'heroImage',
  'themes',
  'highlights',
  'milestones',
  'faq',
  'actions',
  'callout',
  'socialFeed',
  'contact',
]);

/** The most cards any block holds (FAQ); each type's own limit applies when written. */
const ITEMS_MAX = SITE_FAQ_MAX;

/**
 * The operation union over an image field. The wire and Hocuspocus take only URLs a site
 * accepts (`siteOpSchema`); a tool's input takes references the API resolves first
 * (`siteOpInputSchema`, see apps/api `services/sites/siteImages.ts`).
 */
function siteOpUnion<I extends z.ZodType<string>>(image: I) {
  /** Fields of a card. For an action card, `title` is its button text. */
  const itemFields = {
    title: z.string().max(SITE_SECTION_TITLE_MAX).optional(),
    text: markdown.optional(),
    link: link.optional(),
    image: image.optional(),
  };

  const blockFields = {
    title: z.string().max(SITE_TITLE_MAX).optional(),
    subtitle: z.string().max(SITE_TAGLINE_MAX).optional(),
    text: markdown.optional(),
    image: image.optional(),
    layout: siteHeroLayoutSchema.optional(),
    /** Text block: the picture beside the text, on the left or the right. */
    imagePosition: siteImagePositionSchema.optional(),
    /** Themes, Kernpunkte, Aktionen: cards side by side on a wide screen. */
    columns: siteCardColumnsSchema.optional(),
    /** null: the variant decides again. */
    background: siteBlockBackgroundSchema.nullable().optional(),
    instagramUsername: z.string().max(60).optional(),
    /** Callout: the button text and where it leads. */
    button: z.string().max(SITE_ACTION_TEXT_MAX).optional(),
    link: link.optional(),
  };

  return z.discriminatedUnion('op', [
    z.object({
      op: z.literal('set_page'),
      rev,
      site_title: z.string().trim().min(1).max(SITE_TITLE_MAX).optional(),
      tagline: z.string().max(SITE_TAGLINE_MAX).optional(),
      profile_image: image.optional(),
      variant: siteVariantSchema.optional(),
      header: siteHeaderStyleSchema.optional(),
      contact_email: z.union([z.literal(''), z.string().email().max(254)]).optional(),
      contact_phone: z
        .string()
        .max(SITE_PHONE_MAX)
        .regex(/^[0-9 +()/.-]*$/, 'Telefonnummer enthält nicht erlaubte Zeichen')
        .optional(),
    }),
    z.object({ op: z.literal('set_block'), block: siteIdSchema, rev, ...blockFields }),
    z.object({
      op: z.literal('add_block'),
      type: siteAddableBlockTypeSchema,
      /** The page; without it the page of `after`, else the home page. */
      page: siteIdSchema.optional(),
      /** Inserted after this block; without it at the end of the page. */
      after: siteIdSchema.optional(),
      ...blockFields,
      items: z.array(z.object(itemFields)).max(ITEMS_MAX).optional(),
    }),
    z.object({
      op: z.literal('move_block'),
      block: siteIdSchema,
      /** Position on its page from 1; on the home page 1 is right below the profile. */
      to: z.number().int().min(1).max(SITE_BLOCKS_MAX),
    }),
    z.object({ op: z.literal('hide_block'), block: siteIdSchema, hidden: z.boolean() }),
    z.object({ op: z.literal('remove_block'), block: siteIdSchema, rev }),
    z.object({
      op: z.literal('add_item'),
      block: siteIdSchema,
      after: siteIdSchema.optional(),
      ...itemFields,
    }),
    z.object({
      op: z.literal('set_item'),
      block: siteIdSchema,
      item: siteIdSchema,
      rev,
      ...itemFields,
    }),
    z.object({
      op: z.literal('move_item'),
      block: siteIdSchema,
      item: siteIdSchema,
      to: z
        .number()
        .int()
        .min(0)
        .max(ITEMS_MAX - 1),
    }),
    z.object({ op: z.literal('remove_item'), block: siteIdSchema, item: siteIdSchema, rev }),
    z.object({
      op: z.literal('add_page'),
      title: z.string().trim().min(1).max(SITE_PAGE_TITLE_MAX),
      /** The blocks it starts with; without it one empty text section. */
      template: sitePageTemplateIdSchema.optional(),
      /** Inserted after this page; without it at the end. */
      after: siteIdSchema.optional(),
    }),
    z.object({
      op: z.literal('set_subpage'),
      page: siteIdSchema,
      rev,
      title: z.string().trim().min(1).max(SITE_PAGE_TITLE_MAX).optional(),
      slug: z.string().max(SITE_PAGE_SLUG_MAX).optional(),
      hidden: z.boolean().optional(),
    }),
    z.object({
      op: z.literal('move_page'),
      page: siteIdSchema,
      /** Position among the pages; 1 is right after the home page. */
      to: z
        .number()
        .int()
        .min(1)
        .max(SITE_PAGES_MAX - 1),
    }),
    z.object({ op: z.literal('remove_page'), page: siteIdSchema, rev }),
  ]);
}

export const siteOpSchema = siteOpUnion(image);

/** A tool's input: images as `mediathek:<id>`, `stock:<Stichwort>` or a URL from the read. */
export const siteOpInputSchema = siteOpUnion(z.string().max(SITE_URL_MAX));
export type SiteOpInput = z.infer<typeof siteOpInputSchema>;

export type SiteOp = z.infer<typeof siteOpSchema>;
export type SiteOpKind = SiteOp['op'];

export const siteOpsSchema = z.array(siteOpSchema).min(1).max(SITE_OPS_MAX);

export const siteOpsBodySchema = z.object({ ops: siteOpsSchema });

export const siteOpIssueSchema = z.object({ path: z.string(), message: z.string() });
export type SiteOpIssue = z.infer<typeof siteOpIssueSchema>;

/** Hocuspocus answers of `POST /internal/site/:id/ops`. */
export const SITE_OPS_INVALID_CODE = 'SITE_OPS_INVALID';
export const SITE_DRAFT_CHANGED_CODE = 'SITE_DRAFT_CHANGED';
export const SITE_NOT_SEEDED_CODE = 'SITE_NOT_SEEDED';
