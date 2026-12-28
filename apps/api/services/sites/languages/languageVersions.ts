/**
 * Language versions of a published one-pager: machine translations and the page in Leichte
 * Sprache. Making one runs in the background; its state is the row's `status`.
 */
import {
  type PublishedSiteSnapshot,
  SITE_EASY_LANGUAGE,
  type SiteEasyTextResponse,
  type SiteLanguage,
  siteLanguage,
  siteLanguageSchema,
  type SiteLanguagesResponse,
  type SiteTranslationText,
  type SiteVersionLanguage,
  type UpdateSiteLanguagesBody,
} from '@gruenerator/contracts';
import { and, eq, lt, ne, or, sql } from 'drizzle-orm';

import {
  type SiteLanguageVersionRow,
  siteLanguageVersions,
  type SiteTranslations,
  userSites,
} from '../../../database/schema/sites.js';
import { getDrizzleInstance } from '../../../database/services/DrizzleService.js';
import { notTrashed } from '../../../database/trash.js';
import { createLogger } from '../../../utils/logger.js';
import { runWithUsageContext } from '../../../utils/usageContext.js';
import { translateGermanXml, translationErrorMessage } from '../../translation/translate.js';
import { parsePublishedSnapshot } from '../publishedSite.js';

import { type EasyLanguageTransfer, writeEasyLanguageDraft } from './easyLanguage.js';
import { collectSiteTexts, siteTextsHash, type SiteText } from './siteTexts.js';
import { textFromXml, textToXml } from './translationXml.js';

const log = createLogger('siteLanguages');

/** A run that is still `working` after this long died with its process. */
const RUN_TIMEOUT_MS = 15 * 60 * 1000;
/** Someone may publish again while a run is under way; the run then goes on with the new texts. */
const MAX_ROUNDS = 3;

const isStale = (row: SiteLanguageVersionRow): boolean =>
  row.status === 'working' && Date.now() - row.started_at.getTime() > RUN_TIMEOUT_MS;

const versionKey = (siteId: string, language: SiteVersionLanguage) =>
  and(eq(siteLanguageVersions.site_id, siteId), eq(siteLanguageVersions.language, language));

export async function publishedSnapshot(siteId: string): Promise<PublishedSiteSnapshot | null> {
  const [row] = await getDrizzleInstance()
    .select({ published_snapshot: userSites.published_snapshot })
    .from(userSites)
    .where(and(eq(userSites.id, siteId), eq(userSites.is_published, true), notTrashed(userSites)))
    .limit(1);
  return parsePublishedSnapshot(row ?? null);
}

/** Only a one-page website has language versions so far; a link page or business card has none. */
export const hasLanguageVersions = (snapshot: PublishedSiteSnapshot): boolean =>
  snapshot.sections.pages.length === 1 && !snapshot.sections.format;

const missingTexts = (texts: readonly SiteText[], translations: SiteTranslations): SiteText[] =>
  texts.filter((text) => !translations[text.key]);

export async function listSiteLanguages(siteId: string): Promise<SiteLanguagesResponse> {
  const [snapshot, [settings], rows] = await Promise.all([
    publishedSnapshot(siteId),
    getDrizzleInstance()
      .select({ enabled: userSites.languages_enabled, notice: userSites.translation_notice })
      .from(userSites)
      .where(and(eq(userSites.id, siteId), notTrashed(userSites))),
    getDrizzleInstance()
      .select()
      .from(siteLanguageVersions)
      .where(eq(siteLanguageVersions.site_id, siteId))
      .orderBy(siteLanguageVersions.created_at),
  ]);
  const blocked = !snapshot ? 'unpublished' : hasLanguageVersions(snapshot) ? null : 'pages';
  const texts = snapshot ? collectSiteTexts(snapshot) : [];
  const hash = snapshot ? siteTextsHash(snapshot) : null;
  const enabled = settings?.enabled ?? false;
  return {
    enabled,
    notice: settings?.notice ?? true,
    blocked,
    versions: rows.map((row) => {
      const easy = row.language === SITE_EASY_LANGUAGE;
      const stale = isStale(row);
      const released = row.published_text !== null;
      const basis = released ? row.published_hash : row.source_hash;
      return {
        language: row.language,
        status: stale ? 'failed' : row.status,
        error: stale ? 'Der Vorgang wurde unterbrochen. Bitte noch einmal starten.' : row.error,
        online:
          enabled &&
          blocked === null &&
          (easy ? released : Object.keys(row.translations).length > 0),
        outdated:
          hash !== null &&
          (easy
            ? basis !== null && basis !== hash
            : missingTexts(texts, row.translations).length > 0),
        has_draft: row.draft_text !== null,
        draft_waiting: released && row.draft_text !== null && row.draft_text !== row.published_text,
        updated_at: row.updated_at.toISOString(),
      };
    }),
  };
}

export async function updateSiteLanguages(
  siteId: string,
  { enabled, notice }: UpdateSiteLanguagesBody
): Promise<void> {
  if (enabled === undefined && notice === undefined) return;
  await getDrizzleInstance()
    .update(userSites)
    .set({
      ...(enabled === undefined ? {} : { languages_enabled: enabled }),
      ...(notice === undefined ? {} : { translation_notice: notice }),
    })
    .where(and(eq(userSites.id, siteId), notTrashed(userSites)));
}

/** No run holds the version: none is under way, or the last one died with its process. */
const notRunning = (now: Date) =>
  or(
    ne(siteLanguageVersions.status, 'working'),
    lt(siteLanguageVersions.started_at, new Date(now.getTime() - RUN_TIMEOUT_MS))
  )!;

/** Claims the version for one run; false while another run is under way. */
async function claimRun(siteId: string, language: SiteVersionLanguage): Promise<boolean> {
  const now = new Date();
  const claimed = await getDrizzleInstance()
    .insert(siteLanguageVersions)
    .values({ site_id: siteId, language, started_at: now })
    .onConflictDoUpdate({
      target: [siteLanguageVersions.site_id, siteLanguageVersions.language],
      set: { status: 'working', error: null, started_at: now, updated_at: now },
      setWhere: notRunning(now),
    })
    .returning({ id: siteLanguageVersions.id });
  return claimed.length > 0;
}

async function translateTexts(
  texts: readonly SiteText[],
  language: SiteLanguage,
  userId: string
): Promise<SiteTranslations> {
  const snippets = texts.map((text) => textToXml(text.kind, text.source));
  const translated = await translateGermanXml({
    userId,
    texts: snippets.flat(),
    targetLang: siteLanguage(language).deepl,
  });
  const out: SiteTranslations = {};
  let at = 0;
  texts.forEach((text, i) => {
    const count = snippets[i]!.length;
    const result = textFromXml(text.kind, text.source, translated.slice(at, at + count));
    at += count;
    if (result) out[text.key] = { text: result, manual: false };
  });
  return out;
}

/**
 * Adds new translations and drops those whose German text is gone. What the row already holds wins:
 * a correction saved during the run stays.
 */
async function storeTranslations(
  siteId: string,
  language: SiteLanguage,
  added: SiteTranslations,
  keep: readonly string[]
): Promise<void> {
  await getDrizzleInstance()
    .update(siteLanguageVersions)
    .set({
      translations: sql`(
        SELECT COALESCE(jsonb_object_agg(entry.key, entry.value), '{}'::jsonb)
        FROM jsonb_each(${JSON.stringify(added)}::jsonb || ${siteLanguageVersions.translations}) entry
        WHERE ${JSON.stringify(keep)}::jsonb ? entry.key
      )`,
      updated_at: new Date(),
    })
    .where(versionKey(siteId, language));
}

async function runTranslation(
  siteId: string,
  language: SiteLanguage,
  userId: string
): Promise<void> {
  const tried = new Set<string>();
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const snapshot = await publishedSnapshot(siteId);
    if (!snapshot) return;
    const [row] = await getDrizzleInstance()
      .select({ translations: siteLanguageVersions.translations })
      .from(siteLanguageVersions)
      .where(versionKey(siteId, language));
    if (!row) return;
    const texts = collectSiteTexts(snapshot);
    const missing = missingTexts(texts, row.translations).filter((text) => !tried.has(text.key));
    if (missing.length === 0 && round > 0) return;
    missing.forEach((text) => tried.add(text.key));
    const added = missing.length > 0 ? await translateTexts(missing, language, userId) : {};
    await storeTranslations(
      siteId,
      language,
      added,
      texts.map((text) => text.key)
    );
  }
}

async function finishRun(
  siteId: string,
  language: SiteVersionLanguage,
  error: string | null
): Promise<void> {
  await getDrizzleInstance()
    .update(siteLanguageVersions)
    .set({ status: error ? 'failed' : 'ready', error, updated_at: new Date() })
    .where(versionKey(siteId, language));
}

/** Starts a run in the background; false when one is already under way. */
async function startRun(
  siteId: string,
  language: SiteVersionLanguage,
  userId: string,
  run: () => Promise<void>
): Promise<boolean> {
  if (!(await claimRun(siteId, language))) return false;
  void runWithUsageContext({ req: { user: { id: userId } }, feature: 'sites' }, async () => {
    try {
      await run();
      await finishRun(siteId, language, null);
    } catch (error) {
      log.error(`Language version ${language} of ${siteId} failed:`, error);
      await finishRun(
        siteId,
        language,
        language === SITE_EASY_LANGUAGE
          ? 'Der Text in Leichter Sprache konnte nicht erstellt werden. Bitte noch einmal versuchen.'
          : translationErrorMessage(error)
      );
    }
  }).catch((error: unknown) => log.error(`Storing the state of ${siteId} failed:`, error));
  return true;
}

export function startSiteTranslation(
  siteId: string,
  language: SiteLanguage,
  userId: string
): Promise<boolean> {
  return startRun(siteId, language, userId, () => runTranslation(siteId, language, userId));
}

export function startEasyLanguageDraft(
  siteId: string,
  userId: string,
  transfer: EasyLanguageTransfer
): Promise<boolean> {
  return startRun(siteId, SITE_EASY_LANGUAGE, userId, () =>
    writeEasyLanguageDraft(siteId, transfer)
  );
}

/**
 * After publishing or switching on again: translate what is new or changed, in every language the
 * Website has.
 */
export async function refreshSiteTranslations(siteId: string, userId: string): Promise<void> {
  const { enabled, blocked, versions } = await listSiteLanguages(siteId);
  if (!enabled || blocked) return;
  for (const version of versions) {
    if (version.language !== SITE_EASY_LANGUAGE && version.outdated) {
      await startSiteTranslation(siteId, version.language, userId);
    }
  }
}

export async function removeSiteLanguage(
  siteId: string,
  language: SiteVersionLanguage
): Promise<void> {
  await getDrizzleInstance().delete(siteLanguageVersions).where(versionKey(siteId, language));
}

/** Null when the Website has no such translation. */
export async function siteTranslationTexts(
  siteId: string,
  language: SiteLanguage
): Promise<SiteTranslationText[] | null> {
  const [snapshot, [row]] = await Promise.all([
    publishedSnapshot(siteId),
    getDrizzleInstance()
      .select({ translations: siteLanguageVersions.translations })
      .from(siteLanguageVersions)
      .where(versionKey(siteId, language)),
  ]);
  if (!snapshot || !row) return null;
  return collectSiteTexts(snapshot).map(({ key, source }) => ({
    key,
    source,
    text: row.translations[key]?.text ?? null,
    manual: row.translations[key]?.manual ?? false,
  }));
}

/** Null when the Website has no such translation or no longer has the German text. */
export async function setSiteTranslationText(
  siteId: string,
  language: SiteLanguage,
  key: string,
  text: string
): Promise<SiteTranslationText[] | null> {
  const texts = await siteTranslationTexts(siteId, language);
  if (!texts?.some((entry) => entry.key === key)) return null;
  await getDrizzleInstance()
    .update(siteLanguageVersions)
    .set({
      translations: sql`${siteLanguageVersions.translations} || ${JSON.stringify({ [key]: { text, manual: true } })}::jsonb`,
      updated_at: new Date(),
    })
    .where(versionKey(siteId, language));
  return texts.map((entry) => (entry.key === key ? { ...entry, text, manual: true } : entry));
}

export async function siteEasyText(siteId: string): Promise<SiteEasyTextResponse | null> {
  const [row] = await getDrizzleInstance()
    .select({
      draft: siteLanguageVersions.draft_text,
      published: siteLanguageVersions.published_text,
      check: siteLanguageVersions.draft_check,
    })
    .from(siteLanguageVersions)
    .where(versionKey(siteId, SITE_EASY_LANGUAGE));
  return row ? { draft: row.draft ?? '', published: row.published, check: row.check } : null;
}

/** `busy` while a new draft is being written: it would overwrite what is saved here. */
export async function setSiteEasyText(
  siteId: string,
  text: string,
  publish: boolean
): Promise<SiteEasyTextResponse | 'not_found' | 'busy'> {
  const saved = await getDrizzleInstance()
    .update(siteLanguageVersions)
    .set({
      draft_text: text,
      ...(publish
        ? {
            published_text: text,
            published_hash: sql`${siteLanguageVersions.source_hash}`,
            draft_check: null,
          }
        : {}),
      updated_at: new Date(),
    })
    .where(and(versionKey(siteId, SITE_EASY_LANGUAGE), notRunning(new Date())))
    .returning({
      published: siteLanguageVersions.published_text,
      check: siteLanguageVersions.draft_check,
    });
  if (saved[0]) return { draft: text, ...saved[0] };
  return (await siteEasyText(siteId)) ? 'busy' : 'not_found';
}

/** What visitors can switch to, and the content of the version they asked for. */
export interface PublicSiteLanguages {
  languages: SiteVersionLanguage[];
  translations: SiteTranslations | null;
  easyText: string | null;
  /** Translated pages say that an AI translated them. */
  notice: boolean;
}

/** For a Website that is known to be public; the caller has loaded it by the same handle. */
export async function publicSiteLanguages(
  handle: string,
  snapshot: PublishedSiteSnapshot,
  wanted: SiteVersionLanguage | null
): Promise<PublicSiteLanguages> {
  if (!hasLanguageVersions(snapshot)) {
    return { languages: [], translations: null, easyText: null, notice: true };
  }
  const rows = await getDrizzleInstance()
    .select({
      language: siteLanguageVersions.language,
      notice: userSites.translation_notice,
      translations: sql<SiteTranslations | null>`CASE WHEN ${siteLanguageVersions.language} = ${wanted ?? ''} THEN ${siteLanguageVersions.translations} END`,
      easyText: sql<
        string | null
      >`CASE WHEN ${siteLanguageVersions.language} = ${wanted ?? ''} THEN ${siteLanguageVersions.published_text} END`,
    })
    .from(siteLanguageVersions)
    .innerJoin(userSites, eq(userSites.id, siteLanguageVersions.site_id))
    .where(
      and(
        eq(userSites.subdomain, handle),
        eq(userSites.is_published, true),
        eq(userSites.languages_enabled, true),
        notTrashed(userSites),
        or(
          sql`${siteLanguageVersions.published_text} IS NOT NULL`,
          sql`${siteLanguageVersions.translations} <> '{}'::jsonb`
        )
      )
    );
  const order = [...siteLanguageSchema.options, SITE_EASY_LANGUAGE];
  const hit = rows.find((row) => row.language === wanted);
  return {
    languages: rows.map((row) => row.language).sort((a, b) => order.indexOf(a) - order.indexOf(b)),
    translations: hit?.translations ?? null,
    easyText: hit?.easyText ?? null,
    notice: hit?.notice ?? true,
  };
}
