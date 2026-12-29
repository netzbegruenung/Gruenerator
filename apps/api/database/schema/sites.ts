import {
  type ArticleDoc,
  type ModerationState,
  type SiteImageFocus,
  type SitePostStatus,
  type SiteTermKind,
  type SiteDomainOrderProblem,
  type SiteDomainRenewalStatus,
  type SiteDomainOrderStatus,
  type SiteDomainProblem,
  type SiteDomainStatus,
  type SiteEasyCheck,
  type SiteLanguageVersionStatus,
  type SiteRole,
  type SiteChatbotAppearance,
  type SiteChatbotFaqEntry,
  type SiteChatbotModel,
  type SiteChatbotVoice,
  type SiteVersionLanguage,
} from '@gruenerator/contracts';
import { type InferSelectModel, sql } from 'drizzle-orm';
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

/** Eine eingelesene Chatbot-Quelle: Schlüssel (`page:<id>`, `post:<id>`, `faq`) → Dokument. */
export type ChatbotSourceDocs = Record<string, { documentId: string; hash: string }>;

export const userSites = pgTable(
  'user_sites',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // "Angelegt von" — Kontingent und Freischaltung beim Anlegen, kein Sonderrecht.
    user_id: uuid('user_id'),
    // Gesetzt: Projektseite (Admins kommen aus group_memberships).
    group_id: uuid('group_id'),
    subdomain: text('subdomain').notNull(),
    is_published: boolean('is_published').default(false),
    site_title: text('site_title').notNull(),
    tagline: text('tagline'),
    contact_email: text('contact_email'),
    contact_phone: text('contact_phone'),
    contact_website: text('contact_website'),
    social_links: jsonb('social_links').$type<Record<string, unknown>>().default({}),
    theme: text('theme').default('gruene'),
    accent_color: text('accent_color').default('#46962b'),
    profile_image: text('profile_image'),
    background_image: text('background_image'),
    // Object keyed by section name ({ about, heroImage, themes, actions,
    // contact, socialFeed }) — canonical shape is siteSectionsSchema in
    // @gruenerator/contracts. Rich-text contents are ProseMirror JSON docs.
    sections: jsonb('sections').$type<Record<string, unknown>>().default({}),
    created_at: timestamp('created_at', { withTimezone: true }).defaultNow(),
    updated_at: timestamp('updated_at', { withTimezone: true }).defaultNow(),
    deleted_at: timestamp('deleted_at', { withTimezone: true }),
    last_published: timestamp('last_published', { withTimezone: true }),
    visit_count: integer('visit_count').default(0),
    meta_description: text('meta_description'),
    meta_keywords: text('meta_keywords').array(),
    published_snapshot: jsonb('published_snapshot').$type<Record<string, unknown>>(),
    legal: jsonb('legal').$type<Record<string, unknown>>(),
    moderation: text('moderation').$type<ModerationState>().notNull().default('ok'),
    // Sprachfassungen (`services/sites/languages/`): aus heißt offline, nicht gelöscht.
    languages_enabled: boolean('languages_enabled').notNull().default(false),
    translation_notice: boolean('translation_notice').notNull().default(true),
  },
  // Nur unter lebenden Zeilen: eine Website im Papierkorb blockiert ihre Subdomain nicht.
  (t) => [
    uniqueIndex('user_sites_subdomain_unique')
      .on(t.subdomain)
      .where(sql`deleted_at IS NULL`),
    // Up to SITES_PER_ACCOUNT_MAX live sites per account; the limit lives in code.
    index('idx_user_sites_user_live')
      .on(t.user_id)
      .where(sql`deleted_at IS NULL`),
    index('user_sites_group')
      .on(t.group_id)
      .where(sql`group_id IS NOT NULL`),
  ]
);

export type UserSiteRow = InferSelectModel<typeof userSites>;

type TimestampColumns = 'created_at' | 'updated_at' | 'deleted_at' | 'last_published';

/**
 * A `user_sites` row as raw SQL returns it. drizzle's node-postgres driver overrides pg's type
 * parsers, so `db.execute(sql\`... RETURNING *\`)` yields timestamptz as strings; only the query
 * builder and `PostgresService.query` map them to `Date`. Read raw rows through this type.
 */
export type UserSiteRawRow = Omit<UserSiteRow, TimestampColumns> & {
  [K in TimestampColumns]: UserSiteRow[K] extends Date | null
    ? string | Date | null
    : string | Date;
};

export const siteMembers = pgTable(
  'site_members',
  {
    site_id: uuid('site_id').notNull(),
    user_id: uuid('user_id').notNull(),
    role: text('role').$type<SiteRole>().notNull(),
    added_by: uuid('added_by'),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.site_id, t.user_id] }), index('site_members_user').on(t.user_id)]
);

export type SiteMemberRow = InferSelectModel<typeof siteMembers>;

/** Eigene Domain einer Website, eine je Website (`services/sites/customDomains.ts`). */
export const siteDomains = pgTable(
  'site_domains',
  {
    site_id: uuid('site_id').primaryKey(),
    hostname: text('hostname').notNull(),
    verify_token: text('verify_token').notNull(),
    status: text('status').$type<SiteDomainStatus>().notNull().default('pending'),
    problem: text('problem').$type<SiteDomainProblem>(),
    alias_active: boolean('alias_active').notNull().default(false),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    verified_at: timestamp('verified_at', { withTimezone: true }),
    last_checked_at: timestamp('last_checked_at', { withTimezone: true }),
  },
  (t) => [
    // Unique among ACTIVE domains only: an unproven claim must not lock the name for its owner.
    uniqueIndex('site_domains_active_name_unique')
      .on(sql`regexp_replace(${t.hostname}, '^www\\.', '')`)
      .where(sql`${t.status} = 'active'`),
  ]
);

export type SiteDomainRow = InferSelectModel<typeof siteDomains>;

/** Blog article of a Website (`services/sites/blog/`); `published` is the frozen public state. */
export const sitePosts = pgTable(
  'site_posts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    site_id: uuid('site_id').notNull(),
    slug: text('slug').notNull(),
    rev: integer('rev').notNull().default(1),
    status: text('status').$type<SitePostStatus>().notNull().default('draft'),
    title: text('title').notNull().default(''),
    excerpt: text('excerpt').notNull().default(''),
    body: jsonb('body').$type<ArticleDoc>().notNull(),
    cover_image: text('cover_image').notNull().default(''),
    cover_image_focus: jsonb('cover_image_focus').$type<SiteImageFocus>(),
    author_name: text('author_name').notNull().default(''),
    meta_description: text('meta_description').notNull().default(''),
    published: jsonb('published').$type<Record<string, unknown>>(),
    published_at: timestamp('published_at', { withTimezone: true }),
    created_by: uuid('created_by'),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deleted_at: timestamp('deleted_at', { withTimezone: true }),
    document_id: uuid('document_id'),
    text_hash: text('text_hash'),
    published_text_hash: text('published_text_hash'),
  },
  (t) => [
    uniqueIndex('site_posts_document_unique')
      .on(t.document_id)
      .where(sql`deleted_at IS NULL`),
    uniqueIndex('site_posts_slug_unique')
      .on(t.site_id, t.slug)
      .where(sql`deleted_at IS NULL AND slug <> ''`),
  ]
);

export type SitePostRow = InferSelectModel<typeof sitePosts>;

export const siteTerms = pgTable('site_terms', {
  id: uuid('id').primaryKey().defaultRandom(),
  site_id: uuid('site_id').notNull(),
  kind: text('kind').$type<SiteTermKind>().notNull(),
  slug: text('slug').notNull(),
  name: text('name').notNull(),
  created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export type SiteTermRow = InferSelectModel<typeof siteTerms>;

export const sitePostTerms = pgTable(
  'site_post_terms',
  {
    post_id: uuid('post_id').notNull(),
    term_id: uuid('term_id').notNull(),
  },
  (t) => [primaryKey({ columns: [t.post_id, t.term_id] })]
);

/** Chatbot (`services/sites/chatbot/`): eigenständig oder der einer Website; hart gelöscht. */
export const chatbots = pgTable(
  'chatbots',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // Wer die Notebooks freigegeben hat und zahlt.
    owner_user_id: uuid('owner_user_id').notNull(),
    slug_suffix: text('slug_suffix').notNull().unique(),
    // Gesetzt: der Chatbot dieser Website; leer: eigenständig.
    site_id: uuid('site_id').unique(),
    embed_origins: text('embed_origins').array().notNull().default([]),
    enabled: boolean('enabled').notNull().default(false),
    name: text('name').notNull(),
    greeting: text('greeting').notNull().default(''),
    suggestions: jsonb('suggestions').$type<string[]>().notNull().default([]),
    voice: text('voice').$type<SiteChatbotVoice>().notNull().default('assistant'),
    model: text('model').$type<SiteChatbotModel>().notNull().default('gemma_balanced'),
    instructions: text('instructions').notNull().default(''),
    notebook_ids: text('notebook_ids').array().notNull().default([]),
    show_launcher: boolean('show_launcher').notNull().default(true),
    // Kontakt-Knopf: https-Link oder mailto:; leer = E-Mail der Website bzw. kein Knopf.
    contact_url: text('contact_url').notNull().default(''),
    // Seiten und Blog der veröffentlichten Website als Quelle (nur Website-Chatbots).
    use_site_content: boolean('use_site_content').notNull().default(false),
    faq: jsonb('faq').$type<SiteChatbotFaqEntry[]>().notNull().default([]),
    // Farbe, Knopf und Blase; `{}` oder fehlende Felder = Vorgaben (`chatbotAppearance`).
    appearance: jsonb('appearance').$type<Partial<SiteChatbotAppearance>>().notNull().default({}),
    // Das Notebook der Inhaber*in, in das Website und feste Antworten eingelesen werden.
    source_notebook_id: text('source_notebook_id'),
    // Quelle → Dokument und Inhalts-Hash, damit ein Abgleich nur Geändertes neu einbettet.
    source_docs: jsonb('source_docs').$type<ChatbotSourceDocs>().notNull().default({}),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('chatbots_owner').on(t.owner_user_id)]
);

export type ChatbotRow = InferSelectModel<typeof chatbots>;

/** Tageszähler eines Chatbots (Europe/Berlin); nie Fragetexte, bewusst ohne FK auf `chatbots`. */
export const chatbotUsageDaily = pgTable(
  'chatbot_usage_daily',
  {
    chatbot_id: uuid('chatbot_id').notNull(),
    day: date('day').notNull(),
    owner_user_id: uuid('owner_user_id'),
    questions: integer('questions').notNull().default(0),
    unanswered: integer('unanswered').notNull().default(0),
    helpful: integer('helpful').notNull().default(0),
    not_helpful: integer('not_helpful').notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.chatbot_id, t.day] }),
    index('chatbot_usage_owner_day').on(t.owner_user_id, t.day),
  ]
);

/** Domain kaufen: eine Zeile je Kauf (`services/sites/domainOrders.ts`). */
export const siteDomainOrders = pgTable('site_domain_orders', {
  id: uuid('id').primaryKey().defaultRandom(),
  site_id: uuid('site_id'),
  profile_id: uuid('profile_id'),
  domain: text('domain').notNull(),
  status: text('status').$type<SiteDomainOrderStatus>().notNull().default('awaiting_payment'),
  problem: text('problem').$type<SiteDomainOrderProblem>(),
  price_cents: integer('price_cents').notNull(),
  autodns_contact_id: text('autodns_contact_id').notNull(),
  mollie_payment_id: text('mollie_payment_id'),
  checkout_url: text('checkout_url'),
  error_detail: text('error_detail'),
  expires_at: timestamp('expires_at', { withTimezone: true }),
  registration_started_at: timestamp('registration_started_at', { withTimezone: true }),
  refunded_at: timestamp('refunded_at', { withTimezone: true }),
  created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export type SiteDomainOrderRow = InferSelectModel<typeof siteDomainOrders>;

export const siteDomainRenewals = pgTable('site_domain_renewals', {
  id: uuid('id').primaryKey().defaultRandom(),
  order_id: uuid('order_id').notNull(),
  period_end: timestamp('period_end', { withTimezone: true }).notNull(),
  pay_until: timestamp('pay_until', { withTimezone: true }).notNull(),
  status: text('status').$type<SiteDomainRenewalStatus>().notNull().default('due'),
  price_cents: integer('price_cents').notNull(),
  mollie_payment_id: text('mollie_payment_id'),
  reminded_at: timestamp('reminded_at', { withTimezone: true }),
  refunded_at: timestamp('refunded_at', { withTimezone: true }),
  created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export type SiteDomainRenewalRow = InferSelectModel<typeof siteDomainRenewals>;

/** `{ <hash of the German text>: … }`; `manual` marks a correction by a person. */
export type SiteTranslations = Record<string, { text: string; manual: boolean }>;

/** Sprachfassungen einer Website; Leichte Sprache ist öffentlich allein über `published_text`. */
export const siteLanguageVersions = pgTable(
  'site_language_versions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    site_id: uuid('site_id').notNull(),
    language: text('language').$type<SiteVersionLanguage>().notNull(),
    status: text('status').$type<SiteLanguageVersionStatus>().notNull().default('working'),
    error: text('error'),
    translations: jsonb('translations').$type<SiteTranslations>().notNull().default({}),
    draft_text: text('draft_text'),
    published_text: text('published_text'),
    source_hash: text('source_hash'),
    published_hash: text('published_hash'),
    draft_check: text('draft_check').$type<SiteEasyCheck>(),
    started_at: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique('site_language_versions_site_id_language_key').on(t.site_id, t.language)]
);

export type SiteLanguageVersionRow = InferSelectModel<typeof siteLanguageVersions>;
