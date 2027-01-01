/**
 * Zod schemas for the candidate-site builder (/api/sites).
 *
 * `siteSectionsSchema` is the canonical shape of the `sections` jsonb column:
 * an OBJECT keyed by section name.
 */
import { z } from 'zod';

import { slugifyName } from '../slug.js';

import { moderationStateSchema } from './contentReport.js';
import {
  boundedRichTextDoc,
  emptyRichTextDoc,
  getRichTextLength,
  isSafeLinkHref,
  type RichTextDoc,
  SITE_ABOUT_MAX_LENGTH,
  SITE_THEME_CONTENT_MAX_LENGTH,
} from './richtext.js';
import { siteClaimSchema } from './siteClaim.js';
import { publishedSiteFormatSchema, siteFormatSchema } from './siteFormat.js';
import { isUnsplashPhotoUrl } from './unsplash.js';
import { localeSchema, type SupportedLocale } from './userProfile.js';

export const SITE_HANDLE_MIN = 3;
export const SITE_HANDLE_MAX = 30;
/** Live Websites one account may have at a time; trashed ones do not count. */
export const SITES_PER_ACCOUNT_MAX = 25;

/** Rolle auf einer Website; Rangfolge admin > editor > viewer. */
export const siteRoleSchema = z.enum(['admin', 'editor', 'viewer']);
export type SiteRole = z.infer<typeof siteRoleSchema>;
export const RESERVED_SITE_HANDLES: readonly string[] = [
  'www',
  'api',
  'admin',
  'app',
  'mail',
  'ftp',
  'blog',
  'shop',
  'bot',
  'chatbots',
  'test',
  'dev',
  'staging',
  'beta',
  'login',
  'sites',
  'static',
  'assets',
  'impressum',
  'datenschutz',
  'gruene',
  'gruenerator',
  // Editor paths under /sites/ that a handle must not shadow (/sites/<handle> is the editor).
  'neu',
  'erstellen',
  'demo',
  'edit',
];

const HANDLE_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function checkSiteHandle(
  raw: string
): { ok: true; handle: string } | { ok: false; reason: 'invalid' | 'reserved' } {
  const handle = raw.trim().toLowerCase();
  if (
    handle.length < SITE_HANDLE_MIN ||
    handle.length > SITE_HANDLE_MAX ||
    !HANDLE_PATTERN.test(handle)
  ) {
    return { ok: false, reason: 'invalid' };
  }
  if (RESERVED_SITE_HANDLES.includes(handle)) return { ok: false, reason: 'reserved' };
  return { ok: true, handle };
}

/** How many addresses are tried before the last answer stands. */
const HANDLE_CANDIDATES = 20;

/**
 * The addresses to try for a name, best first: `anna`, `anna-2`, …; a form says what it is before
 * it counts: `anna`, `anna-links`, `anna-links-2`, …
 */
export function siteHandleCandidates(base: string, suffix?: 'links' | 'karte'): string[] {
  const endings = suffix ? ['', `-${suffix}`] : [''];
  for (let n = 2; endings.length < HANDLE_CANDIDATES; n++) {
    endings.push(suffix ? `-${suffix}-${n}` : `-${n}`);
  }
  return endings.map((ending) =>
    ending === ''
      ? base
      : // A cut right after a hyphen would leave two in a row.
        `${base.slice(0, SITE_HANDLE_MAX - ending.length).replace(/-$/, '')}${ending}`
  );
}

/** Why an address cannot be had, in the words server, web and app show. */
export const SITE_HANDLE_MESSAGES = {
  invalid:
    'Die Adresse darf nur Kleinbuchstaben, Zahlen und Bindestriche enthalten und muss 3 bis 30 Zeichen lang sein',
  reserved: 'Diese Adresse ist reserviert',
  taken: 'Diese Adresse ist bereits vergeben',
} as const;

/** Shown instead of the address field once a site was published: the address stays. */
export const SITE_ADDRESS_LOCKED_MESSAGE =
  'Die Adresse lässt sich nach dem ersten Veröffentlichen nicht mehr ändern.';

export const SITE_TITLE_MAX = 120;
export const SITE_TAGLINE_MAX = 200;
export const SITE_SECTION_TITLE_MAX = 120;
export const SITE_ACTION_TEXT_MAX = 80;
/** The page head's short lines: the line above the name and the greeting before it. */
export const SITE_HERO_LINE_MAX = 80;
export const SITE_URL_MAX = 500;
export const SITE_THEMES_MAX = 6;
export const SITE_TEXT_MAX_LENGTH = 6000;
export const SITE_LEAD_MAX = 400;
export const SITE_QUOTE_MAX = 300;
export const SITE_PERSON_NAME_MAX = 80;
export const SITE_ROLE_MAX = 120;
export const SITE_CARD_TEXT_MAX = 300;
export const SITE_HIGHLIGHTS_MAX = 5;
export const SITE_MILESTONES_MAX = 10;
export const SITE_FAQ_MAX = 12;
export const SITE_FAQ_ANSWER_MAX_LENGTH = 1500;
export const SITE_ACTIONS_MAX = 6;
export const SITE_SOCIAL_LINKS_MAX = 10;
export const SITE_PHONE_MAX = 40;

export const LEGAL_NAME_MAX = 120;
export const LEGAL_STREET_MAX = 160;
export const LEGAL_POSTAL_CODE_MAX = 12;
export const LEGAL_CITY_MAX = 80;
export const LEGAL_EMAIL_MAX = 254;
const SOCIAL_KEY_MAX = 30;
const INSTAGRAM_USERNAME_MAX = 60;

const urlField = z.string().max(SITE_URL_MAX);

export const siteLegalDraftSchema = z.object({
  name: z.string().max(LEGAL_NAME_MAX).optional(),
  street: z.string().max(LEGAL_STREET_MAX).optional(),
  postal_code: z.string().max(LEGAL_POSTAL_CODE_MAX).optional(),
  city: z.string().max(LEGAL_CITY_MAX).optional(),
  email: z.string().max(LEGAL_EMAIL_MAX).optional(),
  phone: z.string().max(SITE_PHONE_MAX).optional(),
});
export type SiteLegalDraft = z.infer<typeof siteLegalDraftSchema>;

const requiredLegalText = (max: number, message: string) =>
  z.string().trim().min(1, message).max(max);

export const siteLegalSchema = z.object({
  name: requiredLegalText(LEGAL_NAME_MAX, 'Name fehlt'),
  street: requiredLegalText(LEGAL_STREET_MAX, 'Straße fehlt'),
  postal_code: requiredLegalText(LEGAL_POSTAL_CODE_MAX, 'Postleitzahl fehlt'),
  city: requiredLegalText(LEGAL_CITY_MAX, 'Ort fehlt'),
  email: z.string().trim().max(LEGAL_EMAIL_MAX).email('E-Mail-Adresse ist ungültig'),
  phone: z.string().max(SITE_PHONE_MAX).optional(),
});
export type SiteLegal = z.infer<typeof siteLegalSchema>;

const socialLinksDraft = z
  .record(z.string().max(SOCIAL_KEY_MAX), urlField)
  .refine((links) => Object.keys(links).length <= SITE_SOCIAL_LINKS_MAX, {
    message: 'Zu viele Social-Media-Links',
  });

const focusStep = z.union([
  z.literal(0),
  z.literal(25),
  z.literal(50),
  z.literal(75),
  z.literal(100),
]);
export const SITE_IMAGE_FOCUS_STEPS = [0, 25, 50, 75, 100] as const;

/** Where a cropped image stays in view, in percent steps; absent means the centre. */
export const siteImageFocusSchema = z.object({ x: focusStep, y: focusStep });
export type SiteImageFocus = z.infer<typeof siteImageFocusSchema>;

/** Names the role (how dark the leading ground is), not a colour: Tanne in DE, Dunkelgrün in AT. */
export const siteVariantSchema = z.enum(['dunkel', 'hell', 'leuchtend']);
export type SiteVariant = z.infer<typeof siteVariantSchema>;
export const DEFAULT_SITE_VARIANT: SiteVariant = 'dunkel';

export function readSiteVariant(theme: string | null): SiteVariant {
  const parsed = siteVariantSchema.safeParse(theme);
  return parsed.success ? parsed.data : DEFAULT_SITE_VARIANT;
}

/**
 * Header ground: white as on gruene.de, or the colour of the variant. Absent means white.
 * Deprecated 2026-11-25: the header is white in every variant and the hero shows the variant,
 * so the renderer no longer reads this. Stored rows and site docs still carry it (F0), so it
 * stays readable.
 */
/** Longest label a person may give a menu entry. */
export const SITE_NAV_LABEL_MAX = 30;

/**
 * The header menu's settings, all optional: absent means today's menu (default labels, every
 * entry shown, contact as the highlighted button). Entry keys: a section type (`about`,
 * `themes`, `actions`, `contact`) on a one-pager, a page id on a site with further pages,
 * `blog` for the blog; `contact` is the contact button on either.
 */
export const siteNavSchema = z.object({
  labels: z.record(z.string().max(64), z.string().max(SITE_NAV_LABEL_MAX)).optional(),
  hidden: z.array(z.string().max(64)).max(40).optional(),
  contactHighlight: z.boolean().optional(),
});
export type SiteNav = z.infer<typeof siteNavSchema>;

/** Nothing set: the menu reads as before, so the settings are left out of the row. */
export function compactSiteNav(nav: SiteNav | null | undefined): SiteNav | null {
  if (!nav) return null;
  const labels = Object.fromEntries(
    Object.entries(nav.labels ?? {}).filter(([, label]) => label.trim() !== '')
  );
  const out: SiteNav = {
    ...(Object.keys(labels).length > 0 ? { labels } : {}),
    ...(nav.hidden && nav.hidden.length > 0 ? { hidden: nav.hidden } : {}),
    ...(nav.contactHighlight === false ? { contactHighlight: false } : {}),
  };
  return Object.keys(out).length > 0 ? out : null;
}

export const siteHeaderStyleSchema = z.enum(['weiss', 'farbig']);
export type SiteHeaderStyle = z.infer<typeof siteHeaderStyleSchema>;
export const DEFAULT_SITE_HEADER_STYLE: SiteHeaderStyle = 'weiss';

/**
 * Hero layout: portrait beside the text, the portrait as a full-bleed backdrop, the portrait
 * full-bleed with the text on a light card reaching into the page below, or the portrait
 * full-bleed with each text line on a bar of its own. Absent means portrait. Older readers parse
 * an unknown layout leniently (portrait), so a new value is additive.
 */
export const siteHeroLayoutSchema = z.enum(['portrait', 'vollbild', 'karte', 'balken']);
export type SiteHeroLayout = z.infer<typeof siteHeroLayoutSchema>;
export const DEFAULT_SITE_HERO_LAYOUT: SiteHeroLayout = 'portrait';

/** The layouts that fill the hero with the portrait; the only ones that show the claim. */
/**
 * The size of one claim line, chosen in the editor. Absent means automatic: set by the line's
 * length and the look (`claimLineSize` in sites-design).
 */
export const siteClaimSizeSchema = z.enum(['klein', 'mittel', 'gross']);
export type SiteClaimSize = z.infer<typeof siteClaimSizeSchema>;

export function isPhotoHeroLayout(layout: SiteHeroLayout | undefined): boolean {
  return layout === 'vollbild' || layout === 'karte' || layout === 'balken';
}

/**
 * A block's own background, chosen over the colour variant. Absent means automatic: the variant
 * decides. Named by meaning, not by colour, because each country resolves it on its own palette
 * ("hell" is cream in Germany and the Hellgrün tint in Austria). A photo behind a block wins.
 */
export const siteBlockBackgroundSchema = z.enum(['weiss', 'hell', 'dunkel', 'leuchtend']);
export type SiteBlockBackground = z.infer<typeof siteBlockBackgroundSchema>;

/** Where a text block's picture sits beside the text from tablet width up. Absent means right. */
export const siteImagePositionSchema = z.enum(['links', 'rechts']);
export type SiteImagePosition = z.infer<typeof siteImagePositionSchema>;
export const DEFAULT_SITE_IMAGE_POSITION: SiteImagePosition = 'rechts';

/**
 * How many cards a card grid puts side by side on a wide screen. Absent means the block's own
 * layout; phones always stack.
 */
export const siteCardColumnsSchema = z.union([z.literal(2), z.literal(3)]);
export type SiteCardColumns = z.infer<typeof siteCardColumnsSchema>;

/** How many articles the block „Neueste Artikel“ shows. */
export const sitePostsCountSchema = z.union([z.literal(3), z.literal(6)]);
export type SitePostsCount = z.infer<typeof sitePostsCountSchema>;
/** Slug of a blog category (`site_terms.slug`); the block then shows only its articles. */
export const sitePostsCategorySchema = z
  .string()
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

// ── Page blocks ─────────────────────────────────────────────────────────────

/** A block or item id: stored with the page, so a copy or a concurrent move keeps its identity. */
export const siteIdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,40}$/);

export const SITE_BLOCKS_MAX = 20;

export const siteBlockTypeSchema = z.enum([
  'hero',
  'about',
  'heroImage',
  'themes',
  'actions',
  'socialFeed',
  'contact',
  'text',
  'quote',
  'callout',
  'highlights',
  'faq',
  'milestones',
  'posts',
  'chat',
]);
export type SiteBlockType = z.infer<typeof siteBlockTypeSchema>;

/**
 * What the page allows per block type. `max` counts blocks of the type on one page; the hero is
 * pinned to the top. Social feed and contact are page-wide (consent script, `#kontakt`, the
 * contact data), so they come once. The order here is the order of the block picker.
 *
 * Type ids are F0 once merged (Y.Doc, `user_sites.sections`, published snapshots). A new type
 * touches these tables; the compiler reports a missing entry in every one except the
 * `Partial` tables of `fieldBindings.ts` (a missing leaf there stays silently inert):
 * - here: `siteBlockTypeSchema`, this list, `siteBlockObjects`, both union lists, `defaultSiteBlock`
 *   (and `normaliseBlock` for links and images);
 * - `richtext/siteDoc.ts`: `OWN_SCALARS`, for card lists `ITEM_SCALARS` + `EMPTY_ITEM`, for rich
 *   text `BLOCK_RICH_TEXT` / `ITEM_RICH_TEXT`;
 * - sites-design: `SECTION_ANCHORS` + `isBlockEmpty`, `GROUNDS`, `SAMPLES`, `siteCopy`, a section
 *   in `renderBlock`;
 * - sites: `SITE_BLOCK_UI`, `fieldBindings.ts`, `FORMS`, and for card lists `ITEM_NOUN`
 *   (`fieldPaths.ts`) and `CARDS` (`CanvasToolbar.tsx`);
 * - the test fixtures (`textBlocksSnapshot`, `emptyTextBlocks`, the contract `CASES`).
 */
export const SITE_BLOCK_TYPES = [
  { type: 'hero', max: 1, itemMax: null, pinned: true },
  { type: 'about', max: null, itemMax: null, pinned: false },
  { type: 'text', max: null, itemMax: null, pinned: false },
  { type: 'quote', max: null, itemMax: null, pinned: false },
  { type: 'heroImage', max: null, itemMax: null, pinned: false },
  { type: 'themes', max: null, itemMax: SITE_THEMES_MAX, pinned: false },
  { type: 'highlights', max: null, itemMax: SITE_HIGHLIGHTS_MAX, pinned: false },
  { type: 'milestones', max: null, itemMax: SITE_MILESTONES_MAX, pinned: false },
  { type: 'faq', max: null, itemMax: SITE_FAQ_MAX, pinned: false },
  { type: 'actions', max: null, itemMax: SITE_ACTIONS_MAX, pinned: false },
  { type: 'callout', max: null, itemMax: null, pinned: false },
  { type: 'posts', max: 1, itemMax: null, pinned: false },
  { type: 'chat', max: 1, itemMax: null, pinned: false },
  { type: 'socialFeed', max: 1, itemMax: null, pinned: false },
  { type: 'contact', max: 1, itemMax: null, pinned: false },
] as const satisfies readonly {
  type: SiteBlockType;
  max: number | null;
  itemMax: number | null;
  pinned: boolean;
}[];
export type SiteBlockSpec = (typeof SITE_BLOCK_TYPES)[number];

/** The blocks a new site starts with, in this order; new block types are added by hand. */
export const DEFAULT_PAGE_TYPES = [
  'hero',
  'about',
  'heroImage',
  'themes',
  'actions',
  'socialFeed',
  'contact',
] as const satisfies readonly SiteBlockType[];

export function siteBlockSpec<T extends SiteBlockType>(
  type: T
): Extract<SiteBlockSpec, { type: T }> {
  return SITE_BLOCK_TYPES.find((spec) => spec.type === type) as Extract<SiteBlockSpec, { type: T }>;
}

/** The field schemas a block is built from: plain for the stored row, checked for the snapshot. */
export interface SiteBlockFields {
  image: z.ZodType<string>;
  focus: z.ZodOptional<typeof siteImageFocusSchema>;
  sectionTitle: z.ZodType<string>;
  bannerTitle: z.ZodType<string>;
  bannerSubtitle: z.ZodType<string>;
  actionText: z.ZodType<string>;
  link: z.ZodType<string>;
  /** A plain text field up to `max` characters. */
  plain: (max: number) => z.ZodType<string>;
  instagram: z.ZodOptional<z.ZodType<string>>;
  richText: (max: number) => z.ZodType<RichTextDoc>;
  items: <T extends z.ZodType>(item: T, max: number) => z.ZodType<z.output<T>[]>;
  hidden: z.ZodOptional<z.ZodBoolean>;
  background: z.ZodOptional<typeof siteBlockBackgroundSchema>;
  /** A short accent bar under the block's heading. Absent means no bar. */
  headingBar: z.ZodOptional<z.ZodBoolean>;
  layout: z.ZodOptional<typeof siteHeroLayoutSchema>;
  claim: z.ZodOptional<typeof siteClaimSchema>;
  claimSize: z.ZodOptional<typeof siteClaimSizeSchema>;
  /** A picture a block may go without (the text block's). */
  optionalImage: z.ZodOptional<z.ZodType<string>>;
  /** A text up to `max` characters that falls back to a default while absent. */
  optionalText: (max: number) => z.ZodOptional<z.ZodType<string>>;
  imagePosition: z.ZodOptional<typeof siteImagePositionSchema>;
  columns: z.ZodOptional<typeof siteCardColumnsSchema>;
  postsCount: z.ZodOptional<typeof sitePostsCountSchema>;
  postsCategory: z.ZodOptional<typeof sitePostsCategorySchema>;
}

export function siteBlockObjects(f: SiteBlockFields) {
  const base = {
    id: siteIdSchema,
    hidden: f.hidden,
    background: f.background,
    headingBar: f.headingBar,
  };
  return {
    hero: z.object({
      ...base,
      type: z.literal('hero'),
      layout: f.layout,
      claim: f.claim,
      // A second claim line under the first, with its own size (shown apart on vollbild only).
      claim2: f.claim,
      claimSize: f.claimSize,
      claim2Size: f.claimSize,
      // Absent means the default text (party name, greeting, „Mitmachen“).
      kicker: f.optionalText(SITE_HERO_LINE_MAX),
      greeting: f.optionalText(SITE_HERO_LINE_MAX),
      buttonLabel: f.optionalText(SITE_ACTION_TEXT_MAX),
    }),
    about: z.object({
      ...base,
      type: z.literal('about'),
      title: f.sectionTitle,
      content: f.richText(SITE_ABOUT_MAX_LENGTH),
    }),
    text: z.object({
      ...base,
      type: z.literal('text'),
      title: f.sectionTitle,
      lead: f.plain(SITE_LEAD_MAX),
      content: f.richText(SITE_TEXT_MAX_LENGTH),
      imageUrl: f.optionalImage,
      imageFocus: f.focus,
      imagePosition: f.imagePosition,
    }),
    quote: z.object({
      ...base,
      type: z.literal('quote'),
      text: f.plain(SITE_QUOTE_MAX),
      author: f.plain(SITE_PERSON_NAME_MAX),
      role: f.plain(SITE_ROLE_MAX),
    }),
    callout: z.object({
      ...base,
      type: z.literal('callout'),
      title: f.sectionTitle,
      text: f.bannerSubtitle,
      buttonLabel: f.actionText,
      buttonUrl: f.link,
    }),
    highlights: z.object({
      ...base,
      type: z.literal('highlights'),
      title: f.sectionTitle,
      columns: f.columns,
      items: f.items(
        z.object({ id: siteIdSchema, title: f.sectionTitle, text: f.plain(SITE_CARD_TEXT_MAX) }),
        SITE_HIGHLIGHTS_MAX
      ),
    }),
    milestones: z.object({
      ...base,
      type: z.literal('milestones'),
      title: f.sectionTitle,
      items: f.items(
        z.object({ id: siteIdSchema, title: f.sectionTitle, text: f.plain(SITE_CARD_TEXT_MAX) }),
        SITE_MILESTONES_MAX
      ),
    }),
    faq: z.object({
      ...base,
      type: z.literal('faq'),
      title: f.sectionTitle,
      items: f.items(
        z.object({
          id: siteIdSchema,
          title: f.sectionTitle,
          content: f.richText(SITE_FAQ_ANSWER_MAX_LENGTH),
        }),
        SITE_FAQ_MAX
      ),
    }),
    heroImage: z.object({
      ...base,
      type: z.literal('heroImage'),
      imageUrl: f.image,
      imageFocus: f.focus,
      title: f.bannerTitle,
      subtitle: f.bannerSubtitle,
    }),
    themes: z.object({
      ...base,
      type: z.literal('themes'),
      // Absent means the default heading („Meine Themen“).
      title: f.optionalText(SITE_SECTION_TITLE_MAX),
      columns: f.columns,
      items: f.items(
        z.object({
          id: siteIdSchema,
          title: f.sectionTitle,
          imageUrl: f.image,
          imageFocus: f.focus,
          content: f.richText(SITE_THEME_CONTENT_MAX_LENGTH),
        }),
        SITE_THEMES_MAX
      ),
    }),
    actions: z.object({
      ...base,
      type: z.literal('actions'),
      // Absent means the default heading („Mach mit“).
      title: f.optionalText(SITE_SECTION_TITLE_MAX),
      columns: f.columns,
      items: f.items(
        z.object({
          id: siteIdSchema,
          text: f.actionText,
          link: f.link,
          imageUrl: f.image,
          imageFocus: f.focus,
        }),
        SITE_ACTIONS_MAX
      ),
    }),
    posts: z.object({
      ...base,
      type: z.literal('posts'),
      title: f.sectionTitle,
      // The link to all articles; absent means the default („Alle Artikel“).
      linkLabel: f.optionalText(SITE_ACTION_TEXT_MAX),
      count: f.postsCount,
      columns: f.columns,
      category: f.postsCategory,
    }),
    // Opens the Website's Chatbot; the public page leaves it out while the Chatbot does not answer.
    chat: z.object({
      ...base,
      type: z.literal('chat'),
      title: f.sectionTitle,
      text: f.bannerSubtitle,
      buttonLabel: f.actionText,
    }),
    socialFeed: z.object({
      ...base,
      type: z.literal('socialFeed'),
      title: f.sectionTitle,
      instagramUsername: f.instagram,
    }),
    contact: z.object({
      ...base,
      type: z.literal('contact'),
      title: f.sectionTitle,
      backgroundImageUrl: f.image,
      backgroundFocus: f.focus,
    }),
  };
}

const ROW_BLOCKS = siteBlockObjects({
  image: urlField,
  focus: siteImageFocusSchema.optional(),
  sectionTitle: z.string().max(SITE_SECTION_TITLE_MAX),
  bannerTitle: z.string().max(SITE_TITLE_MAX),
  bannerSubtitle: z.string().max(SITE_TAGLINE_MAX),
  actionText: z.string().max(SITE_ACTION_TEXT_MAX),
  link: urlField,
  plain: (max) => z.string().max(max),
  instagram: z.string().max(INSTAGRAM_USERNAME_MAX).optional(),
  richText: (max) => boundedRichTextDoc(max),
  items: (item, max) => z.array(item).max(max),
  hidden: z.boolean().optional(),
  background: siteBlockBackgroundSchema.optional(),
  headingBar: z.boolean().optional(),
  layout: siteHeroLayoutSchema.optional(),
  claim: siteClaimSchema.optional(),
  claimSize: siteClaimSizeSchema.optional(),
  optionalImage: urlField.optional(),
  optionalText: (max) => z.string().max(max).optional(),
  imagePosition: siteImagePositionSchema.optional(),
  columns: siteCardColumnsSchema.optional(),
  postsCount: sitePostsCountSchema.optional(),
  postsCategory: sitePostsCategorySchema.optional(),
});

export const siteBlockSchema = z.discriminatedUnion('type', [
  ROW_BLOCKS.hero,
  ROW_BLOCKS.about,
  ROW_BLOCKS.heroImage,
  ROW_BLOCKS.themes,
  ROW_BLOCKS.actions,
  ROW_BLOCKS.socialFeed,
  ROW_BLOCKS.contact,
  ROW_BLOCKS.text,
  ROW_BLOCKS.quote,
  ROW_BLOCKS.callout,
  ROW_BLOCKS.highlights,
  ROW_BLOCKS.faq,
  ROW_BLOCKS.milestones,
  ROW_BLOCKS.posts,
  ROW_BLOCKS.chat,
]);
export type SiteBlock = z.infer<typeof siteBlockSchema>;
export type SiteBlockOf<T extends SiteBlockType> = Extract<SiteBlock, { type: T }>;
export type SiteThemeItem = SiteBlockOf<'themes'>['items'][number];
export type SiteActionItem = SiteBlockOf<'actions'>['items'][number];
/** Blocks that hold a card list, and their cards. */
export type SiteCardBlock = Extract<SiteBlock, { items: readonly unknown[] }>;
export type SiteCardType = SiteCardBlock['type'];
export type SiteCard = SiteCardBlock['items'][number];

// ── Pages ───────────────────────────────────────────────────────────────────

/**
 * A site is a list of pages; the first is the home page at `/<handle>` and carries the profile.
 * Every further page lives at `/<handle>/<slug>`. A site without further pages is the one-pager
 * every site starts as. Block, card and page ids are unique across the whole site, so a field
 * address (`blocks.<blockId>…`) never needs the page.
 */
export const SITE_PAGES_MAX = 8;
export const SITE_PAGE_TITLE_MAX = 60;
export const SITE_PAGE_SLUG_MAX = 40;
/** Paths under a site that are not pages: the legal pages and the asset prefix. */
export const RESERVED_PAGE_SLUGS: readonly string[] = [
  'impressum',
  'datenschutz',
  '_site',
  'blog',
  'sitemap.xml',
];
const PAGE_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** A link to a page of the same site by id, so a changed path never breaks it. */
const PAGE_LINK_PREFIX = 'page:';
export const sitePageLink = (pageId: string): string => `${PAGE_LINK_PREFIX}${pageId}`;
export function pageLinkTarget(link: string): string | null {
  if (!link.startsWith(PAGE_LINK_PREFIX)) return null;
  const id = link.slice(PAGE_LINK_PREFIX.length);
  return siteIdSchema.safeParse(id).success ? id : null;
}

export const HERO_ON_TOP_MESSAGE = 'Profil muss oben stehen';
const HERO_ONLY_HOME_MESSAGE = 'Das Profil steht nur auf der Startseite';
const DUPLICATE_ID_MESSAGE = 'Kennung doppelt vergeben';
const SLUG_FORMAT_MESSAGE = 'Pfad darf nur Kleinbuchstaben, Ziffern und Bindestriche enthalten';
const SLUG_RESERVED_MESSAGE = 'Diesen Pfad belegen schon Impressum, Datenschutz oder das Blog';
const SLUG_DUPLICATE_MESSAGE = 'Diesen Pfad hat schon eine andere Seite';
const PAGE_TITLE_MESSAGE = 'Seitentitel fehlt';
const PAGE_LINK_MESSAGE =
  'Link führt zu einer Unterseite, die es nicht gibt oder die ausgeblendet ist';

/** Why `slug` cannot be the path of page `pageId` among `pages`; null when it can. */
export function sitePageSlugProblem(
  slug: string,
  pages: readonly { id: string; slug: string }[],
  pageId: string
): string | null {
  if (slug.length > SITE_PAGE_SLUG_MAX || !PAGE_SLUG_PATTERN.test(slug)) return SLUG_FORMAT_MESSAGE;
  if (RESERVED_PAGE_SLUGS.includes(slug)) return SLUG_RESERVED_MESSAGE;
  if (pages.some((page) => page.id !== pageId && page.slug === slug)) return SLUG_DUPLICATE_MESSAGE;
  return null;
}

interface CheckedPage {
  id: string;
  slug: string;
  title: string;
  hidden?: boolean | undefined;
  blocks: readonly SiteBlock[];
}

/**
 * Rules across the pages of a site: the home page first, without a path and with the hero on top;
 * further pages with a free path and no hero; the per-type limits on each page; unique ids across
 * the site. Publishing also needs a title on every further page and each `page:` link pointing at
 * a page that goes online with it.
 */
export function checkSitePages(
  pages: readonly CheckedPage[],
  ctx: z.RefinementCtx,
  options: { publish: boolean }
): void {
  const issue = (path: PropertyKey[], message: string) =>
    ctx.addIssue({ code: 'custom', message, path });
  pages.forEach((page, index) => {
    const heroes = page.blocks.filter((block) => block.type === 'hero').length;
    if (index === 0) {
      if (page.slug !== '') issue([index, 'slug'], 'Die Startseite hat keinen eigenen Pfad');
      if (page.hidden) issue([index, 'hidden'], 'Die Startseite lässt sich nicht ausblenden');
      if (page.blocks[0]?.type !== 'hero' || heroes !== 1) {
        issue([index, 'blocks'], HERO_ON_TOP_MESSAGE);
      }
    } else {
      const problem = sitePageSlugProblem(page.slug, pages, page.id);
      if (problem) issue([index, 'slug'], problem);
      if (heroes > 0) issue([index, 'blocks'], HERO_ONLY_HOME_MESSAGE);
      if (options.publish && page.title.trim() === '') issue([index, 'title'], PAGE_TITLE_MESSAGE);
    }
    for (const spec of SITE_BLOCK_TYPES) {
      if (spec.max === null) continue;
      if (page.blocks.filter((block) => block.type === spec.type).length > spec.max) {
        issue([index, 'blocks'], `Zu viele Bausteine vom Typ ${spec.type}`);
      }
    }
  });
  const seen = new Set<string>();
  const ids = pages.flatMap((page) => [
    page.id,
    ...page.blocks.flatMap((block) => [
      block.id,
      ...('items' in block ? block.items.map((item) => item.id) : []),
    ]),
  ]);
  for (const id of ids) {
    if (seen.has(id)) {
      issue([], DUPLICATE_ID_MESSAGE);
      break;
    }
    seen.add(id);
  }
  if (!options.publish) return;
  const online = new Set(pages.filter((page) => !page.hidden).map((page) => page.id));
  const broken = (link: string) => {
    const target = pageLinkTarget(link);
    return target !== null && !online.has(target);
  };
  pages.forEach((page, pageIndex) => {
    page.blocks.forEach((block, blockIndex) => {
      const at = [pageIndex, 'blocks', blockIndex];
      if (block.type === 'callout' && broken(block.buttonUrl)) {
        issue([...at, 'buttonUrl'], PAGE_LINK_MESSAGE);
      }
      if (block.type === 'actions') {
        block.items.forEach((item, itemIndex) => {
          if (broken(item.link)) issue([...at, 'items', itemIndex, 'link'], PAGE_LINK_MESSAGE);
        });
      }
    });
  });
}

export const sitePageSchema = z.object({
  id: siteIdSchema,
  /** Empty on the home page. */
  slug: z.string().max(SITE_PAGE_SLUG_MAX),
  title: z.string().max(SITE_PAGE_TITLE_MAX),
  hidden: z.boolean().optional(),
  blocks: z.array(siteBlockSchema).max(SITE_BLOCKS_MAX),
});
export type SitePage = z.infer<typeof sitePageSchema>;

export const sitePageListSchema = z
  .array(sitePageSchema)
  .min(1)
  .max(SITE_PAGES_MAX)
  .superRefine((pages, ctx) => checkSitePages(pages, ctx, { publish: false }));

/** Canonical shape of the `sections` jsonb column: site settings plus the pages and their blocks. */
export const siteSectionsSchema = z.object({
  header: siteHeaderStyleSchema.optional(),
  profileImageFocus: siteImageFocusSchema.optional(),
  nav: siteNavSchema.optional(),
  /** The form of the site; absent means a website. */
  format: siteFormatSchema.optional(),
  pages: sitePageListSchema,
});
export type SiteSections = z.infer<typeof siteSectionsSchema>;

/** Every block of the site, page by page. */
export function siteBlocksOf<B>(pages: readonly { blocks: readonly B[] }[]): B[] {
  return pages.flatMap((page) => page.blocks);
}

/** A new, empty block of `type`, with the default texts the page has always started with. */
export function defaultSiteBlock<T extends SiteBlockType>(
  type: T,
  newId: () => string
): SiteBlockOf<T> {
  const id = newId();
  const blocks: { [K in SiteBlockType]: () => SiteBlockOf<K> } = {
    hero: () => ({ id, type: 'hero' }),
    about: () => ({ id, type: 'about', title: 'Wer ich bin', content: emptyRichTextDoc() }),
    text: () => ({ id, type: 'text', title: '', lead: '', content: emptyRichTextDoc() }),
    quote: () => ({ id, type: 'quote', text: '', author: '', role: '' }),
    callout: () => ({
      id,
      type: 'callout',
      title: 'Mach mit!',
      text: '',
      buttonLabel: 'Mitmachen',
      buttonUrl: '#kontakt',
    }),
    highlights: () => ({ id, type: 'highlights', title: 'Wofür ich stehe', items: [] }),
    milestones: () => ({ id, type: 'milestones', title: 'Was ich erreicht habe', items: [] }),
    faq: () => ({ id, type: 'faq', title: 'Fragen und Antworten', items: [] }),
    heroImage: () => ({
      id,
      type: 'heroImage',
      imageUrl: '',
      title: 'Gemeinsam für eine nachhaltige Zukunft!',
      subtitle: '',
    }),
    themes: () => ({ id, type: 'themes', items: [] }),
    actions: () => ({ id, type: 'actions', items: [] }),
    socialFeed: () => ({
      id,
      type: 'socialFeed',
      title: 'Instagram',
      instagramUsername: '',
      // Starts hidden: a feed needs a username first; the toolbar shows it.
      hidden: true,
    }),
    contact: () => ({ id, type: 'contact', title: 'Kontakt', backgroundImageUrl: '' }),
    posts: () => ({ id, type: 'posts', title: 'Neueste Artikel', count: 3 }),
    chat: () => ({
      id,
      type: 'chat',
      title: 'Frag mich',
      text: 'Stell deine Frage. Der Chatbot antwortet aus meinen Unterlagen, mit Quellen.',
      buttonLabel: 'Frage stellen',
    }),
  };
  // `type` reaches here from server-side site ops, too: only own keys, so a name
  // like `constructor` cannot dispatch to an Object.prototype method.
  const make = Object.hasOwn(blocks, type) ? blocks[type] : null;
  if (!make) throw new Error(`unknown site block type: ${String(type)}`);
  return make() as SiteBlockOf<T>;
}

/** The home page a new site starts with: one block of each type, in the standard order. */
export function defaultSiteBlocks(newId: () => string): SiteBlock[] {
  return DEFAULT_PAGE_TYPES.map((type) => defaultSiteBlock(type, newId));
}

/** A new site: the home page only, a one-pager. */
export function defaultSitePages(newId: () => string): SitePage[] {
  return [{ id: newId(), slug: '', title: '', blocks: defaultSiteBlocks(newId) }];
}

/** What a new page starts with. Ids are F0 once merged (the ops of chat and MCP name them). */
export const sitePageTemplateIdSchema = z.enum(['leer', 'ueber-mich', 'themen', 'mitmachen']);
export type SitePageTemplateId = z.infer<typeof sitePageTemplateIdSchema>;

export const SITE_PAGE_TEMPLATES: {
  [K in SitePageTemplateId]: { title: string; blocks: readonly SiteBlockType[] };
} = {
  leer: { title: 'Neue Seite', blocks: ['text'] },
  'ueber-mich': { title: 'Über mich', blocks: ['about', 'milestones', 'quote'] },
  themen: { title: 'Meine Themen', blocks: ['themes', 'faq'] },
  mitmachen: { title: 'Mitmachen', blocks: ['callout', 'actions', 'contact'] },
};

/** A free path for `title`: its slug, else with `-2`, `-3` … appended. */
export function uniqueSitePageSlug(title: string, taken: Iterable<string>): string {
  const used = new Set([...taken, ...RESERVED_PAGE_SLUGS]);
  const base = slugifyName(title, 'seite')
    .slice(0, SITE_PAGE_SLUG_MAX - 3)
    .replace(/-$/, '');
  let slug = base;
  for (let n = 2; used.has(slug); n += 1) slug = `${base}-${n}`;
  return slug;
}

/** A new further page from `template`; its path is free among `takenSlugs`. */
export function defaultSitePage(
  template: SitePageTemplateId,
  newId: () => string,
  options: { title?: string | undefined; takenSlugs: Iterable<string> }
): SitePage {
  const spec = SITE_PAGE_TEMPLATES[template];
  const title = (options.title?.trim() || spec.title).slice(0, SITE_PAGE_TITLE_MAX);
  return {
    id: newId(),
    slug: uniqueSitePageSlug(title, options.takenSlugs),
    title,
    blocks: spec.blocks.map((type) => defaultSiteBlock(type, newId)),
  };
}

const LINK_MESSAGE = 'Link muss mit https:// beginnen';
const IMAGE_MESSAGE = 'Bild muss aus der Mediathek stammen';
const RICH_TEXT_FORMAT_MESSAGE = 'Text enthält nicht erlaubte Formatierung';
const RICH_TEXT_LENGTH_MESSAGE = 'Text ist zu lang';
const PHONE_MESSAGE = 'Telefonnummer enthält nicht erlaubte Zeichen';
const INSTAGRAM_MESSAGE = 'Instagram-Name enthält nicht erlaubte Zeichen';
const PLATFORM_MESSAGE = 'Unbekannte Plattform';

const SNAPSHOT_RICH_TEXT_MAX_DEPTH = 6;
const SNAPSHOT_RICH_TEXT_MAX_NODES = 500;

/** The platforms the site editor offers (HeroSectionEditor `ALL_PLATFORMS`). */
export const sitesSocialPlatformSchema = z.enum([
  'instagram',
  'facebook',
  'twitter',
  'linkedin',
  'mastodon',
  'youtube',
]);
export type SitesSocialPlatform = z.infer<typeof sitesSocialPlatformSchema>;

const snapshotMarkSchema = z.union([
  z.object({ type: z.enum(['bold', 'italic', 'underline']) }).strict(),
  z
    .object({
      type: z.literal('link'),
      attrs: z
        .object({
          href: z.string().refine(isSafeLinkHref, { message: 'unsafe link target' }),
          target: z.null().optional(),
          rel: z.string().max(100).nullable().optional(),
          class: z.null().optional(),
          title: z.string().max(200).nullable().optional(),
        })
        .strict(),
    })
    .strict(),
]);

type SnapshotNode = {
  type: string;
  attrs?: Record<string, unknown> | undefined;
  marks?: { type: string; attrs?: Record<string, unknown> | undefined }[] | undefined;
  text?: string | undefined;
  content?: SnapshotNode[] | undefined;
};

/**
 * Closed per node type, mirroring `siteRichTextExtensions`
 * (richtext/index.ts): Document, Paragraph, Text, HardBreak, Bold, Italic,
 * Underline, Link (safe href only), Heading (levels 2 and 3), BulletList, OrderedList, ListItem.
 */
const snapshotNodeSchema: z.ZodType<SnapshotNode> = z.lazy(() => {
  const children = z.array(snapshotNodeSchema).optional();
  const marks = z.array(snapshotMarkSchema).optional();
  return z.union([
    z.object({ type: z.literal('text'), text: z.string(), marks }).strict(),
    z.object({ type: z.literal('hardBreak'), marks }).strict(),
    z.object({ type: z.literal('paragraph'), content: children }).strict(),
    z
      .object({
        type: z.literal('heading'),
        attrs: z.object({ level: z.union([z.literal(2), z.literal(3)]) }).strict(),
        content: children,
      })
      .strict(),
    z.object({ type: z.literal('bulletList'), content: children }).strict(),
    z
      .object({
        type: z.literal('orderedList'),
        attrs: z
          .object({ start: z.number().int().positive().optional(), type: z.null().optional() })
          .strict()
          .optional(),
        content: children,
      })
      .strict(),
    z.object({ type: z.literal('listItem'), content: children }).strict(),
  ]);
});

const snapshotDocSchema = z
  .object({ type: z.literal('doc'), content: z.array(snapshotNodeSchema).optional() })
  .strict();

/** Iterative, so a hostile nesting cannot overflow the stack before the bound applies. */
function measureRichText(doc: unknown): { depth: number; nodes: number } {
  let depth = 0;
  let nodes = 0;
  const stack: { value: unknown; depth: number }[] = [{ value: doc, depth: 0 }];
  while (stack.length > 0) {
    const item = stack.pop();
    if (!item || typeof item.value !== 'object' || item.value === null) continue;
    nodes += 1;
    depth = Math.max(depth, item.depth);
    if (nodes > SNAPSHOT_RICH_TEXT_MAX_NODES || depth > SNAPSHOT_RICH_TEXT_MAX_DEPTH) break;
    const content = (item.value as { content?: unknown }).content;
    if (Array.isArray(content)) {
      for (const child of content) stack.push({ value: child, depth: item.depth + 1 });
    }
  }
  return { depth, nodes };
}

/** Rich text as the public renderer may receive it: closed node and mark set, no free attrs. */
export const snapshotRichTextDoc = (maxLength: number) =>
  z.custom<RichTextDoc>().superRefine((value, ctx) => {
    const { depth, nodes } = measureRichText(value);
    if (depth > SNAPSHOT_RICH_TEXT_MAX_DEPTH || nodes > SNAPSHOT_RICH_TEXT_MAX_NODES) {
      ctx.addIssue({ code: 'custom', message: RICH_TEXT_FORMAT_MESSAGE });
      return;
    }
    const parsed = snapshotDocSchema.safeParse(value);
    if (!parsed.success) {
      ctx.addIssue({ code: 'custom', message: RICH_TEXT_FORMAT_MESSAGE });
      return;
    }
    if (getRichTextLength(value) > maxLength) {
      ctx.addIssue({ code: 'custom', message: RICH_TEXT_LENGTH_MESSAGE });
    }
  });

const isHttpUrl = (value: string): boolean => {
  if (!/^https?:\/\//i.test(value)) return false;
  try {
    const url = new URL(value);
    return (
      (url.protocol === 'https:' || url.protocol === 'http:') &&
      url.username === '' &&
      url.password === ''
    );
  } catch {
    return false;
  }
};

const isMailtoLink = (value: string): boolean => {
  if (!/^mailto:/i.test(value)) return false;
  const address = value.slice('mailto:'.length);
  return !/[?\s]/.test(address) && z.string().email().safeParse(address).success;
};

export const isActionLink = (value: string): boolean =>
  isHttpUrl(value) ||
  isMailtoLink(value) ||
  /^#[a-z][a-z0-9-]*$/.test(value) ||
  pageLinkTarget(value) !== null;

/** Own media library, stock, or a photo hotlinked from Unsplash (credited at the image). */
export const isSiteImage = (value: string): boolean =>
  value === '' ||
  /^\/api\/share\/[A-Za-z0-9_-]{6,128}\/preview$/.test(value) ||
  /^\/api\/image-picker\/stock-image\/[A-Za-z0-9_-]+\.[A-Za-z0-9]+$/.test(value) ||
  isUnsplashPhotoUrl(value);

const snapshotImage = urlField.refine(isSiteImage, { message: IMAGE_MESSAGE });
const snapshotLink = urlField.refine(isActionLink, { message: LINK_MESSAGE });
const snapshotSocialUrl = urlField.refine(isHttpUrl, { message: LINK_MESSAGE });
const snapshotPhone = z
  .string()
  .max(SITE_PHONE_MAX)
  .regex(/^[0-9 +()/.-]{0,40}$/, PHONE_MESSAGE);

const EMPTY_LEGAL = { name: '', street: '', postal_code: '', city: '', email: '' };

/** One hero, first: an existing one moves up, a missing one is added. */
export function withHeroOnTop<B extends { id: string; type: SiteBlockType }>(blocks: B[]): B[] {
  const hero = blocks.find((block) => block.type === 'hero');
  const rest = blocks.filter((block) => block.type !== 'hero');
  const top = hero ?? (defaultSiteBlock('hero', () => uniqueHeroId(blocks)) as unknown as B);
  return [top, ...rest];
}

function uniqueHeroId(blocks: readonly { id: string }[]): string {
  const taken = new Set(blocks.map((block) => block.id));
  let id = 'hero';
  for (let n = 2; taken.has(id); n += 1) id = `hero-${n}`;
  return id;
}

function snapshotSchemaFor(mode: 'publish' | 'preview') {
  // `.catch` keeps the output type, so both modes infer the same shape.
  const lenient = <T extends z.ZodType>(schema: T, fallback: z.output<T>): T =>
    mode === 'preview' ? (schema.catch(fallback) as unknown as T) : schema;

  const image = lenient(snapshotImage, '');
  const sectionTitle = lenient(z.string().max(SITE_SECTION_TITLE_MAX), '');
  const richText = (max: number) => lenient(snapshotRichTextDoc(max), emptyRichTextDoc());

  const focus = lenient(siteImageFocusSchema.optional(), undefined);

  const blockObjects = siteBlockObjects({
    image,
    focus,
    sectionTitle,
    bannerTitle: lenient(z.string().max(SITE_TITLE_MAX), ''),
    bannerSubtitle: lenient(z.string().max(SITE_TAGLINE_MAX), ''),
    actionText: lenient(z.string().max(SITE_ACTION_TEXT_MAX), ''),
    link: lenient(snapshotLink, ''),
    plain: (max) => lenient(z.string().max(max), ''),
    instagram: lenient(
      z
        .union([z.literal(''), z.string().regex(/^[A-Za-z0-9._]{1,30}$/, INSTAGRAM_MESSAGE)])
        .optional(),
      ''
    ),
    richText,
    items: (item, max) => lenient(z.array(item).max(max), []),
    hidden: lenient(z.boolean().optional(), undefined),
    background: lenient(siteBlockBackgroundSchema.optional(), undefined),
    headingBar: lenient(z.boolean().optional(), undefined),
    layout: lenient(siteHeroLayoutSchema.optional(), undefined),
    claim: lenient(siteClaimSchema.optional(), undefined),
    claimSize: lenient(siteClaimSizeSchema.optional(), undefined),
    optionalImage: lenient(snapshotImage.optional(), undefined),
    optionalText: (max) => lenient(z.string().max(max).optional(), undefined),
    imagePosition: lenient(siteImagePositionSchema.optional(), undefined),
    columns: lenient(siteCardColumnsSchema.optional(), undefined),
    postsCount: lenient(sitePostsCountSchema.optional(), undefined),
    postsCategory: lenient(sitePostsCategorySchema.optional(), undefined),
  });
  const block = z.discriminatedUnion('type', [
    blockObjects.hero,
    blockObjects.about,
    blockObjects.heroImage,
    blockObjects.themes,
    blockObjects.actions,
    blockObjects.socialFeed,
    blockObjects.contact,
    blockObjects.text,
    blockObjects.quote,
    blockObjects.callout,
    blockObjects.highlights,
    blockObjects.faq,
    blockObjects.milestones,
    blockObjects.posts,
    blockObjects.chat,
  ]);
  const pageFields = {
    id: siteIdSchema,
    slug: lenient(z.string().max(SITE_PAGE_SLUG_MAX), ''),
    title: lenient(z.string().max(SITE_PAGE_TITLE_MAX), ''),
    hidden: lenient(z.boolean().optional(), undefined),
  };
  // Publishing checks the site as a whole; the preview drops a block or page that does not parse,
  // keeps the hero on the home page only and always has a home page, so one broken entry never
  // blanks the editor.
  const pages =
    mode === 'preview'
      ? z
          .array(
            z.object({
              ...pageFields,
              blocks: z
                .array(z.unknown())
                .max(SITE_BLOCKS_MAX)
                .catch([])
                .transform((raw) =>
                  raw.flatMap((entry) => {
                    const parsed = block.safeParse(entry);
                    return parsed.success ? [parsed.data] : [];
                  })
                ),
            })
          )
          .max(SITE_PAGES_MAX)
          .catch([])
          .transform((list): typeof list => {
            const [home, ...rest] = list;
            return [
              {
                id: home?.id ?? 'start',
                slug: '',
                title: home?.title ?? '',
                blocks: withHeroOnTop(home?.blocks ?? []),
              },
              ...rest.map((page) => ({
                ...page,
                blocks: page.blocks.filter((entry) => entry.type !== 'hero'),
              })),
            ];
          })
      : z
          .array(z.object({ ...pageFields, blocks: z.array(block).max(SITE_BLOCKS_MAX) }))
          .min(1)
          .max(SITE_PAGES_MAX)
          .superRefine((list, ctx) => checkSitePages(list, ctx, { publish: true }));

  const sections = z.object({
    header: lenient(siteHeaderStyleSchema.optional(), undefined),
    profileImageFocus: focus,
    nav: lenient(siteNavSchema.optional(), undefined),
    format:
      mode === 'preview'
        ? siteFormatSchema.optional().catch(undefined)
        : publishedSiteFormatSchema.optional(),
    pages,
  });

  const socialLinks =
    mode === 'preview'
      ? z
          .record(z.string(), z.string())
          .catch({})
          .transform((links) =>
            Object.fromEntries(
              Object.entries(links).filter(
                ([key, value]) =>
                  sitesSocialPlatformSchema.safeParse(key).success && isHttpUrl(value)
              )
            )
          )
      : z.record(z.string().max(SOCIAL_KEY_MAX), snapshotSocialUrl).superRefine((links, ctx) => {
          const keys = Object.keys(links);
          if (keys.length > SITE_SOCIAL_LINKS_MAX) {
            ctx.addIssue({ code: 'custom', message: 'Zu viele Social-Media-Links' });
          }
          for (const key of keys) {
            if (!sitesSocialPlatformSchema.safeParse(key).success) {
              ctx.addIssue({ code: 'custom', message: PLATFORM_MESSAGE, path: [key] });
            }
          }
        });

  const legal = siteLegalSchema.extend({ phone: snapshotPhone.optional() });
  const legalField = <T extends z.ZodType>(schema: T) => lenient(schema, '' as z.output<T>);
  const legalLenient = z.object({
    name: legalField(legal.shape.name),
    street: legalField(legal.shape.street),
    postal_code: legalField(legal.shape.postal_code),
    city: legalField(legal.shape.city),
    email: legalField(legal.shape.email),
    phone: lenient(snapshotPhone, '').optional(),
  });

  return z.object({
    version: z.literal(3),
    locale: localeSchema,
    site_title: lenient(z.string().trim().min(1, 'Titel fehlt').max(SITE_TITLE_MAX), ''),
    tagline: lenient(z.string().max(SITE_TAGLINE_MAX), ''),
    profile_image: image,
    contact_email: lenient(z.union([z.literal(''), z.string().max(LEGAL_EMAIL_MAX).email()]), ''),
    contact_phone: lenient(snapshotPhone, ''),
    social_links: socialLinks,
    sections,
    legal: mode === 'preview' ? legalLenient.catch(EMPTY_LEGAL) : legal,
    variant: lenient(siteVariantSchema.default(DEFAULT_SITE_VARIANT), DEFAULT_SITE_VARIANT),
  });
}

export const publishedSiteSnapshotSchema = snapshotSchemaFor('publish');
export const previewSiteSnapshotSchema = snapshotSchemaFor('preview');

/** Mirrors the user_sites row (apps/api/database/schema/sites.ts) as serialized to JSON. */
export const siteSchema = z.object({
  id: z.string(),
  user_id: z.string().nullable(),
  subdomain: z.string(),
  is_published: z.boolean().nullable(),
  site_title: z.string(),
  tagline: z.string().nullable(),
  contact_email: z.string().nullable(),
  contact_phone: z.string().nullable(),
  contact_website: z.string().nullable(),
  social_links: z.record(z.string(), z.string()).nullable(),
  theme: z.string().nullable(),
  accent_color: z.string().nullable(),
  profile_image: z.string().nullable(),
  background_image: z.string().nullable(),
  sections: siteSectionsSchema.nullable(),
  created_at: z.string().nullable(),
  updated_at: z.string().nullable(),
  last_published: z.string().nullable(),
  visit_count: z.number().nullable(),
  meta_description: z.string().nullable(),
  meta_keywords: z.array(z.string()).nullable(),
  legal: siteLegalDraftSchema.nullable(),
  moderation: moderationStateSchema,
  has_unpublished_changes: z.boolean(),
  published_snapshot: previewSiteSnapshotSchema.nullable(),
});
export type Site = z.infer<typeof siteSchema>;
export type PublishedSiteSnapshot = z.infer<typeof publishedSiteSnapshotSchema>;

export const sitePublishIssueSchema = z.object({ path: z.string(), message: z.string() });
export type SitePublishIssue = z.infer<typeof sitePublishIssueSchema>;
export const sitePublishErrorSchema = z.object({
  error: z.string(),
  issues: z.array(sitePublishIssueSchema),
});

export type SiteSnapshotSource = Pick<
  Site,
  | 'site_title'
  | 'tagline'
  | 'profile_image'
  | 'theme'
  | 'contact_email'
  | 'contact_phone'
  | 'social_links'
  | 'sections'
  | 'legal'
>;

// A stored or half-typed value can be anything; the schema blanks a non-string afterwards.
const toPreviewUrl = (url: unknown): string =>
  (typeof url === 'string' ? url : '').replace(
    /^(\/api\/share\/[A-Za-z0-9_-]+)\/download$/,
    '$1/preview'
  );

const GREETING_PREFIX =
  /^\s{0,8}(?:(?:hallo|hi|hey|servus|moin|moin moin|grüß gott|grüß dich|grüezi|guten tag|liebe besucher\*?innen)[\s,!.:–-]{0,8})?(?:ich bin|ich heiße|mein name ist|ich heisse)\s{1,8}/i;

const TRAILING_PUNCTUATION = new Set([...' \t\n\r!.,:;–-']);

function trimEndChars(value: string, chars: ReadonlySet<string>): string {
  let end = value.length;
  while (end > 0 && chars.has(value[end - 1] ?? '')) end -= 1;
  return value.slice(0, end);
}

/** The name field holds only the name: a greeting the model put there is cut off. */
export function stripGreeting(heading: string): string {
  const stripped = trimEndChars(
    heading
      .replace(GREETING_PREFIX, '')
      .replace(/^(?:hallo|hi|hey|servus|moin|grüß gott)[\s,!.:–-]{1,8}/i, ''),
    TRAILING_PUNCTUATION
  ).trim();
  return stripped === '' ? heading : stripped;
}

// TODO(#5789): unverified — confirm the Austrian membership URL
export const SITE_MEMBER_LINKS: Record<SupportedLocale, string> = {
  'de-DE': 'https://www.gruene.de/mitglied-werden',
  'de-AT': 'https://www.gruene.at/mitmachen',
};

const SLASH = new Set(['/']);

const sameMemberUrl = (url: string): string =>
  trimEndChars(url.trim().replace(/^(https?:\/\/)www\./i, '$1'), SLASH).toLowerCase();
const KNOWN_MEMBER_URLS = new Set(Object.values(SITE_MEMBER_LINKS).map(sameMemberUrl));

/** Swaps only the party's own member URLs to the locale's one; every other link stays as typed. */
function localizeActionLink(link: string, locale: SupportedLocale): string {
  return KNOWN_MEMBER_URLS.has(sameMemberUrl(link)) ? SITE_MEMBER_LINKS[locale] : link;
}

function normaliseBlock(block: SiteBlock, locale: SupportedLocale): SiteBlock {
  switch (block.type) {
    case 'heroImage':
      return { ...block, imageUrl: toPreviewUrl(block.imageUrl) };
    case 'text':
      return block.imageUrl ? { ...block, imageUrl: toPreviewUrl(block.imageUrl) } : block;
    case 'themes':
      return {
        ...block,
        items: block.items.map((item) => ({ ...item, imageUrl: toPreviewUrl(item.imageUrl) })),
      };
    case 'actions':
      return {
        ...block,
        items: block.items.map((item) => ({
          ...item,
          link: localizeActionLink(item.link, locale),
          imageUrl: toPreviewUrl(item.imageUrl),
        })),
      };
    case 'callout':
      return { ...block, buttonUrl: localizeActionLink(block.buttonUrl, locale) };
    case 'contact':
      return { ...block, backgroundImageUrl: toPreviewUrl(block.backgroundImageUrl) };
    default:
      return block;
  }
}

export interface SiteSnapshotOptions {
  /** Keep hidden blocks and pages (marked `hidden: true`), for the editor canvas. */
  includeHidden?: boolean;
}

function snapshotCandidate(
  source: SiteSnapshotSource,
  locale: SupportedLocale,
  options: SiteSnapshotOptions = {}
) {
  const legal = source.legal ?? {};
  const socialLinks = Object.fromEntries(
    Object.entries(source.social_links ?? {}).filter(([, value]) => value.trim() !== '')
  );
  const sections = source.sections;
  const shown = <T extends { hidden?: boolean | undefined }>(entry: T) =>
    options.includeHidden || !entry.hidden;
  const pages = (sections?.pages ?? []).filter(shown).map((page) => ({
    id: page.id,
    slug: page.slug,
    title: page.title,
    ...(page.hidden ? { hidden: true } : {}),
    blocks: page.blocks.filter(shown).map((block) => normaliseBlock(block, locale)),
  }));
  return {
    version: 3,
    locale,
    site_title: source.site_title,
    tagline: source.tagline ?? '',
    profile_image: toPreviewUrl(source.profile_image),
    contact_email: source.contact_email ?? '',
    contact_phone: source.contact_phone ?? '',
    social_links: socialLinks,
    sections: {
      ...(sections?.header ? { header: sections.header } : {}),
      ...(sections?.profileImageFocus ? { profileImageFocus: sections.profileImageFocus } : {}),
      ...(compactSiteNav(sections?.nav) ? { nav: compactSiteNav(sections?.nav)! } : {}),
      ...(sections?.format ? { format: sections.format } : {}),
      pages,
    },
    legal: {
      name: legal.name ?? '',
      street: legal.street ?? '',
      postal_code: legal.postal_code ?? '',
      city: legal.city ?? '',
      email: legal.email ?? '',
      ...(legal.phone ? { phone: legal.phone } : {}),
    },
    variant: readSiteVariant(source.theme),
  };
}

/**
 * An index path of the pages → the editor's address by id: `blocks.<blockId>.items.<itemId>.link`
 * for a block (ids are unique across the site), `pages.<pageId>.slug` for a page.
 */
export function sitePagesIssuePath(
  path: readonly PropertyKey[],
  pages: readonly { id: string; blocks: readonly SiteBlock[] }[]
): string {
  if (typeof path[0] !== 'number') return ['pages', ...path.map(String)].join('.');
  const page = pages[path[0]];
  if (!page) return 'pages';
  if (path[1] !== 'blocks' || typeof path[2] !== 'number') {
    return ['pages', page.id, ...path.slice(1).map(String)].join('.');
  }
  const block = page.blocks[path[2]];
  if (!block) return ['pages', page.id, 'blocks'].join('.');
  const rest = path.slice(3).map(String);
  if (rest[0] === 'items' && 'items' in block && rest[1] !== undefined) {
    const item = block.items[Number(rest[1])];
    if (item) rest[1] = item.id;
  }
  return ['blocks', block.id, ...rest].join('.');
}

function issuePath(path: readonly PropertyKey[], pages: readonly CheckedPage[]): string {
  if (path[0] !== 'sections' || path[1] !== 'pages') return path.map(String).join('.');
  return sitePagesIssuePath(path.slice(2), pages);
}

export function buildSiteSnapshot(
  source: SiteSnapshotSource,
  locale: SupportedLocale
): { ok: true; snapshot: PublishedSiteSnapshot } | { ok: false; issues: SitePublishIssue[] } {
  if (!source.legal) {
    return { ok: false, issues: [{ path: 'legal', message: 'Impressumsangaben fehlen' }] };
  }
  const candidate = snapshotCandidate(source, locale);
  const parsed = publishedSiteSnapshotSchema.safeParse(candidate);
  if (parsed.success) return { ok: true, snapshot: parsed.data };
  return {
    ok: false,
    issues: parsed.error.issues.map((issue) => ({
      path: issuePath(issue.path, candidate.sections.pages),
      message: issue.message,
    })),
  };
}

/** Never fails: whatever does not validate is replaced by its empty value, for the editor preview. */
export function buildSitePreviewSnapshot(
  source: SiteSnapshotSource,
  locale: SupportedLocale,
  options: SiteSnapshotOptions = {}
): PublishedSiteSnapshot {
  return previewSiteSnapshotSchema.parse(snapshotCandidate(source, locale, options));
}

export const siteResponseSchema = z.object({ site: siteSchema });
export const mySiteResponseSchema = z.object({
  site: siteSchema.nullable(),
  public_origin: z.string().nullable(),
});
/**
 * A block as far as its colour goes: what `blockGrounds` reads. Every `SiteBlock` is one, so the
 * page and the overview tile paint with the same rules.
 */
export const siteGroundBlockSchema = z.object({
  id: z.string(),
  type: siteBlockTypeSchema,
  hidden: z.boolean().optional(),
  background: siteBlockBackgroundSchema.optional(),
  layout: siteHeroLayoutSchema.optional(),
  backgroundImageUrl: z.string().optional(),
  imageUrl: z.string().optional(),
});
export type SiteGroundBlock = z.infer<typeof siteGroundBlockSchema>;

/**
 * What the overview tile draws of a site: the home page's blocks as `SiteGroundBlock`s, the
 * tagline and the hero's claim as plain text. Read from `user_sites`, i.e. the last published
 * state (or the state at creation), never the live draft.
 */
export const siteListPreviewSchema = z.object({
  tagline: z.string(),
  claim: z.string(),
  blocks: z.array(siteGroundBlockSchema).max(SITE_BLOCKS_MAX),
  format: siteFormatSchema.optional(),
});
export type SiteListPreview = z.infer<typeof siteListPreviewSchema>;

export const siteSummarySchema = siteSchema
  .pick({
    id: true,
    subdomain: true,
    site_title: true,
    is_published: true,
    last_published: true,
    moderation: true,
    updated_at: true,
    profile_image: true,
    theme: true,
  })
  .extend({ preview: siteListPreviewSchema.nullable() });
export type SiteSummary = z.infer<typeof siteSummarySchema>;
/** A list entry: the summary plus the caller's role and the project a project site belongs to. */
export const siteListItemSchema = siteSummarySchema.extend({
  role: siteRoleSchema,
  group: z.object({ id: z.string(), name: z.string() }).nullable(),
  /** Whether the caller created the site (counts against their quota), not just administers it. */
  is_creator: z.boolean(),
  /**
   * The current draft as a page on the Sites host, behind a short-lived token. Omitted where no
   * Sites host is configured, and by servers older than the field: clients fall back to `preview`.
   */
  preview_url: z.string().optional(),
  /** Whether the site has a published article. Omitted by servers older than the field. */
  has_posts: z.boolean().optional(),
});
export type SiteListItem = z.infer<typeof siteListItemSchema>;

/** The live state of a site's draft, read from the editor's document and not from the row. */
export const siteDraftStatusSchema = z.object({
  /** The site is published and its draft would publish something else. */
  has_changes: z.boolean(),
  page_count: z.number().int().nonnegative(),
});
export type SiteDraftStatus = z.infer<typeof siteDraftStatusSchema>;

/** What a site's card says about it: hidden by moderation, else published or draft. */
export type SiteStatus = 'published' | 'draft' | 'hidden';

export const SITE_STATUS_LABEL: Record<SiteStatus, string> = {
  published: 'Veröffentlicht',
  draft: 'Entwurf',
  hidden: 'Ausgeblendet',
};

export function siteStatus(site: Pick<SiteSummary, 'moderation' | 'is_published'>): SiteStatus {
  if (site.moderation !== 'ok') return 'hidden';
  return site.is_published ? 'published' : 'draft';
}

/**
 * The overview's sections, shared by web and app: sites I created (the personal quota counts
 * these), project sites, and the rest shared with me. Empty sections are left out. The ids are
 * literals, so a caller that singles out a section by id stops compiling when one is renamed.
 */
export function siteSections(sites: readonly SiteListItem[]) {
  return [
    {
      id: 'sites-mine' as const,
      title: 'Meine Websites',
      sites: sites.filter((s) => s.group === null && s.is_creator),
    },
    {
      id: 'sites-projects' as const,
      title: 'Projekte',
      sites: sites.filter((s) => s.group !== null),
    },
    {
      id: 'sites-shared' as const,
      title: 'Mit mir geteilt',
      sites: sites.filter((s) => s.group === null && !s.is_creator),
    },
  ].filter((section) => section.sites.length > 0);
}

/** The personal quota; a full one still leaves project sites to project admins. */
export function siteQuota(options: {
  sites: readonly SiteListItem[];
  limit: number;
  canCreateInProject: boolean;
}): { ownCount: number; full: boolean } {
  const ownCount = options.sites.filter((s) => s.group === null && s.is_creator).length;
  return { ownCount, full: ownCount >= options.limit && !options.canCreateInProject };
}
export const siteListResponseSchema = z.object({
  sites: z.array(siteListItemSchema),
  public_origin: z.string().nullable(),
  limit: z.number().int(),
});
export const siteByHandleResponseSchema = z.object({
  site: siteSchema,
  role: siteRoleSchema,
  /** The project a project site belongs to; null for a personal site. */
  group: z.object({ id: z.string(), name: z.string() }).nullable(),
  public_origin: z.string().nullable(),
  /**
   * The locale the site is published in (project Landesverband, else the creator's profile),
   * never the viewer's: the editor builds its preview and choices in it.
   */
  locale: localeSchema,
});

export const createSiteBodySchema = z.object({
  subdomain: z.string().min(1).max(SITE_HANDLE_MAX),
  site_title: z.string().min(1).max(SITE_TITLE_MAX),
  tagline: z.string().max(SITE_TAGLINE_MAX).optional(),
  theme: z.string().max(40).optional(),
  contact_email: z.string().max(LEGAL_EMAIL_MAX).optional(),
  contact_phone: z.string().max(SITE_PHONE_MAX).optional(),
  social_links: socialLinksDraft.optional(),
  profile_image: urlField.optional(),
  background_image: urlField.optional(),
  sections: siteSectionsSchema.optional(),
  legal: siteLegalDraftSchema.optional(),
  /** Creates a project site: needs project admin and the caller's own Sites unlock. */
  group_id: z.string().guid().optional(),
});
export type CreateSiteBody = z.infer<typeof createSiteBodySchema>;

/** Body of `POST /api/sites/:id/rename`: the same limits as the title in the editor. */
export const renameSiteBodySchema = z.object({
  site_title: z.string().trim().min(1).max(SITE_TITLE_MAX),
});
export type RenameSiteBody = z.infer<typeof renameSiteBodySchema>;

export const updateUserSiteBodySchema = z.object({
  subdomain: z.string().min(1).max(SITE_HANDLE_MAX).optional(),
  site_title: z.string().max(SITE_TITLE_MAX).optional(),
  theme: siteVariantSchema.optional(),
  tagline: z.string().max(SITE_TAGLINE_MAX).optional(),
  contact_email: z.string().max(LEGAL_EMAIL_MAX).optional(),
  contact_phone: z.string().max(SITE_PHONE_MAX).optional(),
  social_links: socialLinksDraft.optional(),
  accent_color: z.string().max(40).optional(),
  profile_image: urlField.optional(),
  background_image: urlField.optional(),
  sections: siteSectionsSchema.optional(),
  legal: siteLegalDraftSchema.optional(),
  meta_description: z.string().max(300).optional(),
  meta_keywords: z.array(z.string().max(60)).max(30).optional(),
});
export type UpdateSiteBody = z.infer<typeof updateUserSiteBodySchema>;

export const publishSiteBodySchema = z.object({ publish: z.boolean() });

export const checkSubdomainResponseSchema = z.object({
  available: z.boolean(),
  reason: z.enum(['invalid', 'reserved']).optional(),
});
export type CheckSubdomainResponse = z.infer<typeof checkSubdomainResponseSchema>;

export const deleteSiteResponseSchema = z.object({ success: z.boolean() });

export const sitesErrorSchema = z.object({ error: z.string() });

/** One person with access to a site, by the way they got it (the highest role wins). */
export const siteMemberSchema = z.object({
  userId: z.string(),
  displayName: z.string().nullable(),
  role: siteRoleSchema,
  source: z.enum(['member', 'project', 'share']),
  groupId: z.string().nullable(),
});
export type SiteMember = z.infer<typeof siteMemberSchema>;
export const siteMembersResponseSchema = z.object({ members: z.array(siteMemberSchema) });
export const setSiteMemberBodySchema = z.object({ role: siteRoleSchema });
export const siteMemberErrorSchema = z.object({
  error: z.string(),
  code: z.enum(['last_admin', 'not_eligible', 'not_personal']),
});

export type SiteMemberErrorCode = z.infer<typeof siteMemberErrorSchema>['code'];

/** Role names as the share dialog and the app show them. */
export const SITE_ROLE_LABEL: Record<SiteRole, string> = {
  admin: 'Admin',
  editor: 'Bearbeiten',
  viewer: 'Ansehen',
};

const SITE_MEMBER_ERROR_MESSAGE: Record<SiteMemberErrorCode, string> = {
  last_admin: 'Mindestens eine Person muss Admin bleiben.',
  not_eligible: 'Diese Person kann nicht hinzugefügt werden.',
  not_personal: 'Eine Projekt-Website teilst du über ihr Projekt.',
};

export function siteMemberErrorMessage(code: SiteMemberErrorCode): string {
  return SITE_MEMBER_ERROR_MESSAGE[code];
}

/**
 * What the caller may do with a site outside the editor, mirroring the server's role checks:
 * admins publish, change the address, share with people, set up a domain and delete. A project
 * site gets its other people through its project, so only a personal one is shared into
 * projects (`not_personal`). The server still decides.
 */
export function siteCapabilities(site: Pick<SiteListItem, 'role' | 'group'>): {
  manage: boolean;
  shareProjects: boolean;
} {
  const manage = site.role === 'admin';
  return { manage, shareProjects: manage && site.group === null };
}

/** A project a personal site is shared into; `write` lets its members edit. */
export const siteGroupShareSchema = z.object({
  groupId: z.string(),
  name: z.string(),
  write: z.boolean(),
});
export type SiteGroupShare = z.infer<typeof siteGroupShareSchema>;
export const siteGroupsResponseSchema = z.object({ groups: z.array(siteGroupShareSchema) });
export const setSiteGroupBodySchema = z.object({ write: z.boolean() });
