/**
 * Chatbots: Einstellungen (`chatbots`) und Tageszähler (`chatbot_usage_daily`). Ein Chatbot gehört
 * einer Person und hängt höchstens an einer Website; ohne Website ist er eigenständig und läuft
 * unter `grsites.de/bot/<name>-<kürzel>`. Ein Tag ist ein Kalendertag in Europe/Berlin.
 *
 * Rechte: ein eigenständiger Chatbot gehört der Person, die ihn anlegte; der Chatbot einer Website
 * den Admins der Website. Beide brauchen zusätzlich `mayUseChatbots` (prüft die Tür davor).
 */
import {
  type ChatbotListResponse,
  type ChatbotSummary,
  normalizeChatbotContact,
  normalizeEmbedOrigin,
  SITE_CHATBOT_LIMITS,
  type SiteChatbot,
  type SiteChatbotAppearance,
  siteChatbotAppearanceSchema,
  type SiteChatbotDayCount,
  type SiteChatbotProblem,
  type SiteChatbotResponse,
  type SiteChatbotSettings,
} from '@gruenerator/contracts';
import { buildChatbotSlug, extractSlugSuffix, generateSlugSuffix } from '@gruenerator/shared/utils';
import { and, desc, eq, gte, inArray, isNull, or, sql } from 'drizzle-orm';

import { isSystemCollectionId } from '../../../config/systemCollectionsConfig.js';
import {
  type ChatbotRow,
  chatbots,
  chatbotUsageDaily,
  userSites,
} from '../../../database/schema/sites.js';
import { getDrizzleInstance } from '../../../database/services/DrizzleService.js';
import { NotebookQdrantHelper } from '../../../database/services/NotebookQdrantHelper.js';
import { notTrashed } from '../../../database/trash.js';
import { createLogger } from '../../../utils/logger.js';
import { isUniqueViolation } from '../../trash/ownedRowTrash.js';
import { getProfileService } from '../../user/ProfileService.js';
import { customHostnameForHandle } from '../customDomainHosts.js';
import { requireSiteRole } from '../siteAccess.js';
import { listSitesFor, publicSiteOrigin, publicSiteUrl } from '../siteService.js';

import { chatbotProblem } from './botAccess.js';
import {
  audienceOfLocale,
  isReleasableSystemNotebook,
  releasableSystemNotebooks,
  type ReleaseAudience,
} from './botNotebooks.js';
import { removeChatbotSources, syncChatbotSources } from './botSources.js';

const log = createLogger('siteChatbots');

const BERLIN_TODAY = sql`(now() AT TIME ZONE 'Europe/Berlin')::date`;

let notebooks: NotebookQdrantHelper | null = null;
function notebookHelper(): NotebookQdrantHelper {
  return (notebooks ??= new NotebookQdrantHelper());
}

interface BotSite {
  id: string;
  handle: string;
  title: string;
}

export async function chatbotById(id: string): Promise<ChatbotRow | null> {
  const rows = await getDrizzleInstance()
    .select()
    .from(chatbots)
    .where(eq(chatbots.id, id))
    .limit(1);
  return rows[0] ?? null;
}

export async function chatbotForSite(siteId: string): Promise<ChatbotRow | null> {
  const rows = await getDrizzleInstance()
    .select()
    .from(chatbots)
    .where(eq(chatbots.site_id, siteId))
    .limit(1);
  return rows[0] ?? null;
}

/** Der Chatbot zu `<name>-<kürzel>`; gesucht wird nur über das Kürzel. */
export async function chatbotBySlugSuffix(slug: string): Promise<ChatbotRow | null> {
  const suffix = extractSlugSuffix(slug);
  if (!suffix) return null;
  const rows = await getDrizzleInstance()
    .select()
    .from(chatbots)
    .where(eq(chatbots.slug_suffix, suffix))
    .limit(1);
  return rows[0] ?? null;
}

/** Das Aussehen mit Vorgaben für alles, was die Zeile (noch) nicht trägt. */
export function chatbotAppearance(row: Pick<ChatbotRow, 'appearance'>): SiteChatbotAppearance {
  const parsed = siteChatbotAppearanceSchema.safeParse(row.appearance);
  return parsed.success ? parsed.data : siteChatbotAppearanceSchema.parse({});
}

export function chatbotSlug(row: Pick<ChatbotRow, 'name' | 'slug_suffix'>): string {
  return buildChatbotSlug(row.name, row.slug_suffix);
}

/** `<Website>/chat`: die eigene Domain, sobald eine aktiv ist, sonst der Sites-Host. */
export function chatbotPageUrl(handle: string): string | null {
  const own = customHostnameForHandle(handle);
  if (own) return `https://${own}/chat`;
  const site = publicSiteUrl(handle);
  return site ? `${site}/chat` : null;
}

/** Die Adresse der Chat-Seite: `/bot/<slug>` für einen eigenständigen, `<Website>/chat` sonst. */
export function chatbotUrl(row: ChatbotRow, site: BotSite | null): string | null {
  if (site) return chatbotPageUrl(site.handle);
  const origin = publicSiteOrigin();
  return origin ? `${origin}/bot/${chatbotSlug(row)}` : null;
}

async function siteOf(siteId: string | null): Promise<BotSite | null> {
  if (!siteId) return null;
  const rows = await getDrizzleInstance()
    .select({ id: userSites.id, handle: userSites.subdomain, title: userSites.site_title })
    .from(userSites)
    .where(and(eq(userSites.id, siteId), notTrashed(userSites)))
    .limit(1);
  return rows[0] ?? null;
}

/** Die letzten sieben Tage eines Chatbots, ältester zuerst. */
export async function recentChatbotUsage(chatbotId: string): Promise<SiteChatbotDayCount[]> {
  const rows = await getDrizzleInstance()
    .select({
      day: chatbotUsageDaily.day,
      questions: chatbotUsageDaily.questions,
      unanswered: chatbotUsageDaily.unanswered,
      helpful: chatbotUsageDaily.helpful,
      not_helpful: chatbotUsageDaily.not_helpful,
    })
    .from(chatbotUsageDaily)
    .where(
      and(
        eq(chatbotUsageDaily.chatbot_id, chatbotId),
        gte(chatbotUsageDaily.day, sql`${BERLIN_TODAY} - 6`)
      )
    )
    .orderBy(desc(chatbotUsageDaily.day));
  return rows.reverse();
}

/** Die Notebooks, die `userId` freigeben kann: eigene, nicht gelöscht, nicht gesperrt. */
async function releasableNotebooks(userId: string): Promise<{ id: string; name: string }[]> {
  const [own, sourceNotebooks] = await Promise.all([
    notebookHelper().getUserNotebookCollectionsLight(userId),
    // The notebooks a Chatbot fills itself (`botSources.ts`) join its search on their own.
    getDrizzleInstance()
      .select({ id: chatbots.source_notebook_id })
      .from(chatbots)
      .where(
        and(eq(chatbots.owner_user_id, userId), sql`${chatbots.source_notebook_id} IS NOT NULL`)
      ),
  ]);
  const filled = new Set(sourceNotebooks.map((r) => r.id));
  return own
    .filter((n) => n.moderation === 'ok' && !filled.has(n.id))
    .map((n) => ({ id: n.id, name: n.name }))
    .sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

/** Die Zielgruppe (DE/AT) der Person, die einstellt und zahlt: sie bestimmt die System-Notebooks. */
async function audienceOf(userId: string): Promise<ReleaseAudience> {
  return audienceOfLocale((await getProfileService().getProfileById(userId))?.locale);
}

/** Gleicht die Quellen ab; die Antwort braucht den neuen Stand, sonst meldet sie `no_notebook`. */
async function withSources(row: ChatbotRow): Promise<ChatbotRow> {
  const state = await syncChatbotSources(row.id);
  return state ? { ...row, ...state } : row;
}

async function toResponse(
  row: ChatbotRow | null,
  userId: string,
  site: BotSite | null
): Promise<SiteChatbotResponse> {
  const [usage, releasable, audience] = await Promise.all([
    row ? recentChatbotUsage(row.id) : Promise.resolve([]),
    releasableNotebooks(userId),
    audienceOf(userId),
  ]);
  const system_notebooks = releasableSystemNotebooks(audience);
  const limits = { perBotPerDay: SITE_CHATBOT_LIMITS.perBotPerDay };
  if (!row) return { chatbot: null, notebooks: releasable, system_notebooks, usage, limits };
  const problem: SiteChatbotProblem | null = await chatbotProblem(row);
  const chatbot: SiteChatbot = {
    id: row.id,
    slug: chatbotSlug(row),
    enabled: row.enabled,
    name: row.name,
    greeting: row.greeting,
    suggestions: row.suggestions,
    voice: row.voice,
    model: row.model,
    instructions: row.instructions,
    notebook_ids: row.notebook_ids,
    show_launcher: row.show_launcher,
    contact_url: row.contact_url,
    use_site_content: row.use_site_content,
    faq: row.faq,
    embed_origins: row.embed_origins,
    appearance: chatbotAppearance(row),
    url: chatbotUrl(row, site),
    site,
    problem,
  };
  return { chatbot, notebooks: releasable, system_notebooks, usage, limits };
}

/** Der Chatbot einer Website samt Zuständen; ohne Chatbot `chatbot: null`. */
export async function getSiteChatbot(siteId: string, userId: string): Promise<SiteChatbotResponse> {
  return toResponse(await chatbotForSite(siteId), userId, await siteOf(siteId));
}

export type ChatbotAccess =
  | { ok: true; row: ChatbotRow; site: BotSite | null }
  | { ok: false; reason: 'not_found' | 'forbidden' };

/**
 * Darf `userId` diesen Chatbot ändern? Eigenständig nur die Inhaber*in (sonst `not_found`, kein
 * Hinweis auf die Existenz), der Chatbot einer Website die Admins der Website.
 */
export async function accessChatbot(id: string, userId: string): Promise<ChatbotAccess> {
  const row = await chatbotById(id);
  if (!row) return { ok: false, reason: 'not_found' };
  if (!row.site_id) {
    return row.owner_user_id === userId
      ? { ok: true, row, site: null }
      : { ok: false, reason: 'not_found' };
  }
  const role = await requireSiteRole(row.site_id, userId, 'admin');
  if (typeof role === 'string') return { ok: false, reason: role };
  return { ok: true, row, site: await siteOf(row.site_id) };
}

export async function getChatbot(id: string, userId: string): Promise<SiteChatbotResponse | null> {
  const access = await accessChatbot(id, userId);
  return access.ok ? toResponse(access.row, userId, access.site) : null;
}

/** Eigene Chatbots und die der Websites, auf denen die Person Admin ist. */
export async function listChatbots(userId: string): Promise<ChatbotListResponse> {
  const adminSites = (await listSitesFor(userId)).filter((s) => s.role === 'admin');
  const siteById = new Map(
    adminSites.map((s) => [s.id, { id: s.id, handle: s.subdomain, title: s.site_title }])
  );
  const db = getDrizzleInstance();
  const rows = await db
    .select()
    .from(chatbots)
    .where(
      or(
        and(eq(chatbots.owner_user_id, userId), isNull(chatbots.site_id)),
        siteById.size > 0 ? inArray(chatbots.site_id, [...siteById.keys()]) : undefined
      )
    )
    .orderBy(chatbots.created_at);
  const today =
    rows.length > 0
      ? await db
          .select({ id: chatbotUsageDaily.chatbot_id, questions: chatbotUsageDaily.questions })
          .from(chatbotUsageDaily)
          .where(
            and(
              inArray(
                chatbotUsageDaily.chatbot_id,
                rows.map((r) => r.id)
              ),
              eq(chatbotUsageDaily.day, BERLIN_TODAY)
            )
          )
      : [];
  const questions = new Map(today.map((t) => [t.id, t.questions]));
  const summaries: ChatbotSummary[] = await Promise.all(
    rows.map(async (row) => {
      const site = row.site_id ? (siteById.get(row.site_id) ?? null) : null;
      return {
        id: row.id,
        slug: chatbotSlug(row),
        url: chatbotUrl(row, site),
        name: row.name,
        enabled: row.enabled,
        problem: await chatbotProblem(row),
        site,
        questions_today: questions.get(row.id) ?? 0,
      };
    })
  );
  return {
    chatbots: summaries,
    limit: SITE_CHATBOT_LIMITS.perOwnerBots,
    publicOrigin: publicSiteOrigin(),
  };
}

export type SetChatbotResult =
  { ok: true; response: SiteChatbotResponse } | { ok: false; error: string };
export type SetSiteChatbotResult = SetChatbotResult;

type Checked =
  { ok: true; notebookIds: string[]; embedOrigins: string[] } | { ok: false; error: string };

/**
 * Notebooks und Domains prüfen. Die Person, die speichert, zahlt und gibt die Notebooks frei:
 * eine NEU hinzugefügte Id muss ihr eigenes Notebook oder ein für ihre Zielgruppe freigebbares
 * System-Notebook sein (sonst Fehler). Ids, die schon
 * gespeichert waren und nicht mehr ihre eigenen sind oder nicht mehr existieren (gelöscht, oder
 * die Vorgängerin hat gespeichert), fallen still weg, damit das Speichern nicht daran hängt.
 */
async function checkSettings(
  userId: string,
  settings: SiteChatbotSettings,
  stored: readonly string[]
): Promise<Checked> {
  const notebookIds: string[] = [];
  let audience: ReleaseAudience | null = null;
  for (const id of new Set(settings.notebook_ids)) {
    if (isSystemCollectionId(id)) {
      // System-Notebooks: nur, was die Zielgruppe der speichernden Person freigeben darf. Eine
      // schon gespeicherte, die nicht mehr passt, fällt still weg wie ein gelöschtes Notebook.
      audience ??= await audienceOf(userId);
      if (isReleasableSystemNotebook(id, audience)) {
        notebookIds.push(id);
      } else if (!stored.includes(id)) {
        return {
          ok: false,
          error: 'Dieses System-Notebook kannst du für deinen Chatbot nicht freigeben.',
        };
      }
      continue;
    }
    const notebook = await notebookHelper().getNotebookCollection(id);
    if (notebook && notebook.user_id === userId) {
      notebookIds.push(id);
    } else if (!stored.includes(id)) {
      return { ok: false, error: 'Der Chatbot kann nur aus deinen eigenen Notebooks antworten.' };
    }
  }
  const embedOrigins: string[] = [];
  for (const raw of settings.embed_origins) {
    const origin = normalizeEmbedOrigin(raw);
    if (!origin) {
      return {
        ok: false,
        error: `„${raw}“ ist keine gültige Domain. Trag sie so ein: https://beispiel.de`,
      };
    }
    if (!embedOrigins.includes(origin)) embedOrigins.push(origin);
  }
  return { ok: true, notebookIds, embedOrigins };
}

/** Wie viele Chatbots die Person schon hat, ohne `exceptId`. */
async function ownerBotCount(userId: string, exceptId: string | null): Promise<number> {
  const rows = await getDrizzleInstance()
    .select({ n: sql<number>`count(*)::int` })
    .from(chatbots)
    .where(
      exceptId
        ? and(eq(chatbots.owner_user_id, userId), sql`${chatbots.id} <> ${exceptId}`)
        : eq(chatbots.owner_user_id, userId)
    );
  return rows[0]?.n ?? 0;
}

const LIMIT_ERROR = `Du hast schon ${SITE_CHATBOT_LIMITS.perOwnerBots} Chatbots. Entferne einen, bevor du einen neuen anlegst.`;

function valuesOf(userId: string, settings: SiteChatbotSettings, checked: Checked & { ok: true }) {
  return {
    owner_user_id: userId,
    enabled: settings.enabled,
    name: settings.name,
    greeting: settings.greeting,
    suggestions: settings.suggestions,
    voice: settings.voice,
    model: settings.model,
    instructions: settings.instructions,
    notebook_ids: checked.notebookIds,
    show_launcher: settings.show_launcher,
    contact_url: normalizeChatbotContact(settings.contact_url) ?? '',
    use_site_content: settings.use_site_content,
    faq: settings.faq,
    embed_origins: checked.embedOrigins,
    appearance: settings.appearance,
    updated_at: new Date(),
  };
}

/** Fügt eine Zeile ein; ein selten doppeltes Kürzel bekommt ein neues. */
async function insertWithSuffix(
  values: ReturnType<typeof valuesOf>,
  siteId: string | null
): Promise<ChatbotRow | null> {
  const db = getDrizzleInstance();
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const insert = db
        .insert(chatbots)
        .values({ ...values, site_id: siteId, slug_suffix: generateSlugSuffix() });
      // Zwei gleichzeitige Erstspeicherungen einer Website: die zweite ersetzt, statt zu scheitern.
      const rows = await (
        siteId ? insert.onConflictDoUpdate({ target: chatbots.site_id, set: values }) : insert
      ).returning();
      return rows[0] ?? null;
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
    }
  }
  return null;
}

/** Legt einen eigenständigen Chatbot an. Wer ihn anlegt, ist Inhaber*in und zahlt. */
export async function createChatbot(
  userId: string,
  settings: SiteChatbotSettings
): Promise<SetChatbotResult> {
  if ((await ownerBotCount(userId, null)) >= SITE_CHATBOT_LIMITS.perOwnerBots) {
    return { ok: false, error: LIMIT_ERROR };
  }
  const checked = await checkSettings(userId, settings, []);
  if (!checked.ok) return checked;
  const row = await insertWithSuffix(valuesOf(userId, settings, checked), null);
  if (!row)
    return {
      ok: false,
      error: 'Der Chatbot konnte nicht angelegt werden. Versuch es noch einmal.',
    };
  return { ok: true, response: await toResponse(await withSources(row), userId, null) };
}

/**
 * Ersetzt die Einstellungen eines bestehenden Chatbots (Rechte hat der Aufrufer geprüft,
 * `accessChatbot`). Wer speichert, wird Inhaber*in: diese Person gibt die Notebooks frei und zahlt.
 */
export async function saveChatbot(
  row: ChatbotRow,
  userId: string,
  settings: SiteChatbotSettings
): Promise<SetChatbotResult> {
  if (
    row.owner_user_id !== userId &&
    (await ownerBotCount(userId, row.id)) >= SITE_CHATBOT_LIMITS.perOwnerBots
  ) {
    return { ok: false, error: LIMIT_ERROR };
  }
  const checked = await checkSettings(userId, settings, row.notebook_ids);
  if (!checked.ok) return checked;
  const rows = await getDrizzleInstance()
    .update(chatbots)
    .set(valuesOf(userId, settings, checked))
    .where(eq(chatbots.id, row.id))
    .returning();
  const saved = rows[0];
  if (!saved) return { ok: false, error: 'Der Chatbot existiert nicht mehr.' };
  // Einlesen vor der Antwort: sonst meldet sie „kein Notebook“, bis die Quellen da sind.
  const synced = await withSources(saved);
  return { ok: true, response: await toResponse(synced, userId, await siteOf(saved.site_id)) };
}

/** Legt den Chatbot einer Website an oder ersetzt ihn (Rolle `admin` hat der Aufrufer geprüft). */
export async function setSiteChatbot(
  siteId: string,
  userId: string,
  settings: SiteChatbotSettings
): Promise<SetSiteChatbotResult> {
  const existing = await chatbotForSite(siteId);
  if (existing) return saveChatbot(existing, userId, settings);
  if ((await ownerBotCount(userId, null)) >= SITE_CHATBOT_LIMITS.perOwnerBots) {
    return { ok: false, error: LIMIT_ERROR };
  }
  const checked = await checkSettings(userId, settings, []);
  if (!checked.ok) return checked;
  const row = await insertWithSuffix(valuesOf(userId, settings, checked), siteId);
  if (!row)
    return {
      ok: false,
      error: 'Der Chatbot konnte nicht angelegt werden. Versuch es noch einmal.',
    };
  return {
    ok: true,
    response: await toResponse(await withSources(row), userId, await siteOf(siteId)),
  };
}

/**
 * Entfernt den Chatbot und seine Zähler bis gestern. Die von heute bleiben stehen: sonst ließen
 * sich die Tageslimits (je Person und Instanz) durch Löschen und Neuanlegen zurücksetzen.
 */
export async function removeChatbot(id: string): Promise<boolean> {
  const db = getDrizzleInstance();
  const row = await chatbotById(id);
  if (row) {
    await removeChatbotSources(row).catch((err: unknown) =>
      log.warn(`[siteChatbots] ${id}: sources not removed`, err)
    );
  }
  const removed = await db
    .delete(chatbots)
    .where(eq(chatbots.id, id))
    .returning({ id: chatbots.id });
  await db
    .delete(chatbotUsageDaily)
    .where(
      and(eq(chatbotUsageDaily.chatbot_id, id), sql`${chatbotUsageDaily.day} < ${BERLIN_TODAY}`)
    );
  return removed.length > 0;
}

/** Entfernt den Chatbot einer Website. Knopf und `<Website>/chat` sind danach weg (404). */
export async function removeSiteChatbot(siteId: string): Promise<boolean> {
  const row = await chatbotForSite(siteId);
  return row ? removeChatbot(row.id) : false;
}

/**
 * Bucht eine Frage auf den heutigen Tag, aber nur unter beiden Tageslimits: je Chatbot und über
 * alle Chatbots der zahlenden Person. Ein Upsert, damit gleichzeitige Fragen das Limit je Chatbot
 * nicht überholen; die Summe je Person ist eine Momentaufnahme und darf um gleichzeitige Fragen
 * überschritten werden. `false` = Limit erreicht, nichts gebucht.
 */
export async function claimChatbotQuestion(chatbotId: string, ownerId: string): Promise<boolean> {
  const result = await getDrizzleInstance().execute(sql`
    INSERT INTO chatbot_usage_daily (chatbot_id, day, owner_user_id, questions)
    SELECT ${chatbotId}::uuid, ${BERLIN_TODAY}, ${ownerId}::uuid, 1
    WHERE (
      SELECT COALESCE(SUM(questions), 0) FROM chatbot_usage_daily
      WHERE owner_user_id = ${ownerId}::uuid AND day = ${BERLIN_TODAY}
    ) < ${SITE_CHATBOT_LIMITS.perOwnerPerDay}
    AND (
      SELECT COALESCE(SUM(questions), 0) FROM chatbot_usage_daily
      WHERE day = ${BERLIN_TODAY}
    ) < ${SITE_CHATBOT_LIMITS.perInstancePerDay}
    ON CONFLICT (chatbot_id, day) DO UPDATE
      SET questions = chatbot_usage_daily.questions + 1,
          owner_user_id = EXCLUDED.owner_user_id
      WHERE chatbot_usage_daily.questions < ${SITE_CHATBOT_LIMITS.perBotPerDay}
    RETURNING questions`);
  return result.rows.length > 0;
}

/** Eine gebuchte Frage blieb ohne Antwort aus den Quellen. */
export async function markChatbotUnanswered(chatbotId: string): Promise<void> {
  await getDrizzleInstance()
    .update(chatbotUsageDaily)
    .set({ unanswered: sql`${chatbotUsageDaily.unanswered} + 1` })
    .where(
      and(eq(chatbotUsageDaily.chatbot_id, chatbotId), eq(chatbotUsageDaily.day, BERLIN_TODAY))
    );
}

/**
 * Bucht einen Daumen auf den heutigen Tag. Nur der Zähler, nie ein Text oder Bezug zur Frage; eine
 * Zeile ohne Fragen ist möglich (Abstimmung über Mitternacht), sie zählt in keiner Summe als Frage.
 * Gibt die Daumen des Tages nach dieser Buchung zurück.
 */
export async function recordChatbotVote(
  chatbotId: string,
  ownerId: string,
  vote: 'helpful' | 'not_helpful'
): Promise<{ helpful: number; not_helpful: number }> {
  const helpful = vote === 'helpful' ? 1 : 0;
  const result = await getDrizzleInstance().execute(sql`
    INSERT INTO chatbot_usage_daily (chatbot_id, day, owner_user_id, helpful, not_helpful)
    VALUES (${chatbotId}::uuid, ${BERLIN_TODAY}, ${ownerId}::uuid, ${helpful}, ${1 - helpful})
    ON CONFLICT (chatbot_id, day) DO UPDATE
      SET helpful = chatbot_usage_daily.helpful + ${helpful},
          not_helpful = chatbot_usage_daily.not_helpful + ${1 - helpful}
    RETURNING helpful, not_helpful`);
  const row = result.rows[0] as { helpful?: number; not_helpful?: number } | undefined;
  return { helpful: Number(row?.helpful ?? 0), not_helpful: Number(row?.not_helpful ?? 0) };
}
