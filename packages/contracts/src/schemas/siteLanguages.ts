import { z } from 'zod';

/**
 * The languages a Website can be translated into. The codes are part of public addresses.
 * Arabic has a globe: no single country stands for its speakers.
 */
export const SITE_LANGUAGES = [
  { code: 'en', flag: '🇬🇧', name: 'English', label: 'Englisch', deepl: 'EN-GB' },
  { code: 'fr', flag: '🇫🇷', name: 'Français', label: 'Französisch', deepl: 'FR' },
  { code: 'es', flag: '🇪🇸', name: 'Español', label: 'Spanisch', deepl: 'ES' },
  { code: 'it', flag: '🇮🇹', name: 'Italiano', label: 'Italienisch', deepl: 'IT' },
  { code: 'pl', flag: '🇵🇱', name: 'Polski', label: 'Polnisch', deepl: 'PL' },
  { code: 'ro', flag: '🇷🇴', name: 'Română', label: 'Rumänisch', deepl: 'RO' },
  { code: 'tr', flag: '🇹🇷', name: 'Türkçe', label: 'Türkisch', deepl: 'TR' },
  { code: 'uk', flag: '🇺🇦', name: 'Українська', label: 'Ukrainisch', deepl: 'UK' },
  { code: 'ru', flag: '🇷🇺', name: 'Русский', label: 'Russisch', deepl: 'RU' },
  { code: 'ar', flag: '🌐', name: 'العربية', label: 'Arabisch', deepl: 'AR' },
] as const;

export const siteLanguageSchema = z.enum([
  'en',
  'fr',
  'es',
  'it',
  'pl',
  'ro',
  'tr',
  'uk',
  'ru',
  'ar',
]);
export type SiteLanguage = z.infer<typeof siteLanguageSchema>;

/** Leichte Sprache: its own page, written from the Website and released by a person. */
export const SITE_EASY_LANGUAGE = 'leichte-sprache';
export const siteVersionLanguageSchema = z.enum([
  ...siteLanguageSchema.options,
  SITE_EASY_LANGUAGE,
]);
export type SiteVersionLanguage = z.infer<typeof siteVersionLanguageSchema>;

export function siteLanguage(code: SiteLanguage): (typeof SITE_LANGUAGES)[number] {
  return SITE_LANGUAGES.find((language) => language.code === code)!;
}

export const SITE_EASY_TEXT_MAX = 40_000;
/** Longest correction of one text: the longest rich text of a Website with room to grow. */
export const SITE_TRANSLATION_MAX = 20_000;

export const siteLanguageVersionStatusSchema = z.enum(['working', 'ready', 'failed']);
export type SiteLanguageVersionStatus = z.infer<typeof siteLanguageVersionStatusSchema>;

export const siteLanguageVersionSchema = z.object({
  language: siteVersionLanguageSchema,
  status: siteLanguageVersionStatusSchema,
  error: z.string().nullable(),
  /** Visitors can open this version right now. */
  online: z.boolean(),
  /** The published Website has texts this version does not know yet. */
  outdated: z.boolean(),
  /** Leichte Sprache: a text someone may have edited exists, whatever the last run did. */
  has_draft: z.boolean(),
  /** Leichte Sprache: the draft differs from the text that is online. */
  draft_waiting: z.boolean(),
  updated_at: z.string(),
});
export type SiteLanguageVersion = z.infer<typeof siteLanguageVersionSchema>;

/** Why a Website cannot have language versions right now. */
export const siteLanguagesBlockedSchema = z.enum(['unpublished', 'pages']);

export const siteLanguagesResponseSchema = z.object({
  /** Switched on in the settings. Off keeps every version but takes it offline. */
  enabled: z.boolean(),
  /** Translated pages say that an AI translated them. */
  notice: z.boolean(),
  blocked: siteLanguagesBlockedSchema.nullable(),
  versions: z.array(siteLanguageVersionSchema),
});
export type SiteLanguagesResponse = z.infer<typeof siteLanguagesResponseSchema>;

export const updateSiteLanguagesBodySchema = z.object({
  enabled: z.boolean().optional(),
  notice: z.boolean().optional(),
});
export type UpdateSiteLanguagesBody = z.infer<typeof updateSiteLanguagesBodySchema>;

export const siteTranslationTextSchema = z.object({
  key: z.string(),
  source: z.string(),
  /** Null while the text has not been translated: the page shows the German text. */
  text: z.string().nullable(),
  manual: z.boolean(),
});
export type SiteTranslationText = z.infer<typeof siteTranslationTextSchema>;
export const siteTranslationTextsResponseSchema = z.object({
  texts: z.array(siteTranslationTextSchema),
});

export const setSiteTranslationTextBodySchema = z.object({
  key: z.string().min(1).max(64),
  text: z.string().trim().min(1).max(SITE_TRANSLATION_MAX),
});

/** What the check of a new draft left open; null when it passed or a person released the text. */
export const siteEasyCheckSchema = z.enum(['open', 'unchecked']);
export type SiteEasyCheck = z.infer<typeof siteEasyCheckSchema>;

export const siteEasyTextResponseSchema = z.object({
  draft: z.string(),
  published: z.string().nullable(),
  check: siteEasyCheckSchema.nullable(),
});
export type SiteEasyTextResponse = z.infer<typeof siteEasyTextResponseSchema>;
export const setSiteEasyTextBodySchema = z.object({
  text: z.string().trim().min(1).max(SITE_EASY_TEXT_MAX),
  publish: z.boolean(),
});
