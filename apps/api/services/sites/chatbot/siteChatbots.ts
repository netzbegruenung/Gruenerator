/**
 * Der Chatbot einer Website: Einstellungen (`site_chatbots`) und Tageszähler
 * (`site_chatbot_usage_daily`). Ein Tag ist ein Kalendertag in Europe/Berlin.
 */
import {
  SITE_CHATBOT_LIMITS,
  type SiteChatbot,
  type SiteChatbotDayCount,
  type SiteChatbotProblem,
  type SiteChatbotResponse,
  type SiteChatbotSettings,
} from '@gruenerator/contracts';
import { and, desc, eq, gte, sql } from 'drizzle-orm';

import {
  siteChatbots,
  siteChatbotUsageDaily,
  userSites,
  type SiteChatbotRow,
} from '../../../database/schema/sites.js';
import { getDrizzleInstance } from '../../../database/services/DrizzleService.js';
import { NotebookQdrantHelper } from '../../../database/services/NotebookQdrantHelper.js';
import { notTrashed } from '../../../database/trash.js';
import { customHostnameForHandle } from '../customDomainHosts.js';
import { publicSiteUrl } from '../siteService.js';

import { chatbotProblem } from './botAccess.js';

const BERLIN_TODAY = sql`(now() AT TIME ZONE 'Europe/Berlin')::date`;

let notebooks: NotebookQdrantHelper | null = null;
function notebookHelper(): NotebookQdrantHelper {
  return (notebooks ??= new NotebookQdrantHelper());
}

export async function chatbotForSite(siteId: string): Promise<SiteChatbotRow | null> {
  const rows = await getDrizzleInstance()
    .select()
    .from(siteChatbots)
    .where(eq(siteChatbots.site_id, siteId))
    .limit(1);
  return rows[0] ?? null;
}

/** Die letzten sieben Tage eines Chatbots, ältester zuerst. */
export async function recentChatbotUsage(siteId: string): Promise<SiteChatbotDayCount[]> {
  const rows = await getDrizzleInstance()
    .select({
      day: siteChatbotUsageDaily.day,
      questions: siteChatbotUsageDaily.questions,
      unanswered: siteChatbotUsageDaily.unanswered,
    })
    .from(siteChatbotUsageDaily)
    .where(
      and(
        eq(siteChatbotUsageDaily.site_id, siteId),
        gte(siteChatbotUsageDaily.day, sql`${BERLIN_TODAY} - 6`)
      )
    )
    .orderBy(desc(siteChatbotUsageDaily.day));
  return rows.reverse();
}

/** Die Notebooks, die `userId` freigeben kann: eigene, nicht gelöscht, nicht gesperrt. */
async function releasableNotebooks(userId: string): Promise<{ id: string; name: string }[]> {
  const own = await notebookHelper().getUserNotebookCollectionsLight(userId);
  return own
    .filter((n) => n.moderation === 'ok')
    .map((n) => ({ id: n.id, name: n.name }))
    .sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

async function toResponse(
  row: SiteChatbotRow | null,
  siteId: string,
  pageUrl: string | null,
  userId: string
): Promise<SiteChatbotResponse> {
  const [usage, notebooks] = await Promise.all([
    recentChatbotUsage(siteId),
    releasableNotebooks(userId),
  ]);
  const limits = { perBotPerDay: SITE_CHATBOT_LIMITS.perBotPerDay };
  if (!row) return { chatbot: null, notebooks, usage, limits };
  const problem: SiteChatbotProblem | null = await chatbotProblem(row);
  const chatbot: SiteChatbot = {
    enabled: row.enabled,
    name: row.name,
    greeting: row.greeting,
    suggestions: row.suggestions,
    voice: row.voice,
    model: row.model,
    instructions: row.instructions,
    notebook_ids: row.notebook_ids,
    show_launcher: row.show_launcher,
    url: pageUrl,
    problem,
  };
  return { chatbot, notebooks, usage, limits };
}

/** `<Website>/chat`: die eigene Domain, sobald eine aktiv ist, sonst der Sites-Host. */
export function chatbotPageUrl(handle: string): string | null {
  const own = customHostnameForHandle(handle);
  if (own) return `https://${own}/chat`;
  const site = publicSiteUrl(handle);
  return site ? `${site}/chat` : null;
}

async function pageUrlOf(siteId: string): Promise<string | null> {
  const rows = await getDrizzleInstance()
    .select({ subdomain: userSites.subdomain })
    .from(userSites)
    .where(and(eq(userSites.id, siteId), notTrashed(userSites)))
    .limit(1);
  return rows[0] ? chatbotPageUrl(rows[0].subdomain) : null;
}

export async function getSiteChatbot(siteId: string, userId: string): Promise<SiteChatbotResponse> {
  return toResponse(await chatbotForSite(siteId), siteId, await pageUrlOf(siteId), userId);
}

export type SetSiteChatbotResult =
  { ok: true; response: SiteChatbotResponse } | { ok: false; error: string };

/**
 * Legt den Chatbot an oder ersetzt ihn. Wer speichert, wird `owner_user_id`: diese Person gibt die
 * Notebooks frei und zahlt. Deshalb muss jedes Notebook ihr eigenes sein — fremde, geteilte oder
 * gelöschte lehnt das ab.
 */
export async function setSiteChatbot(
  siteId: string,
  userId: string,
  settings: SiteChatbotSettings
): Promise<SetSiteChatbotResult> {
  const notebookIds = [...new Set(settings.notebook_ids)];
  for (const id of notebookIds) {
    const notebook = await notebookHelper().getNotebookCollection(id);
    if (!notebook || notebook.user_id !== userId) {
      return {
        ok: false,
        error: 'Der Chatbot kann nur aus deinen eigenen Notebooks antworten.',
      };
    }
  }
  const values = {
    owner_user_id: userId,
    enabled: settings.enabled,
    name: settings.name,
    greeting: settings.greeting,
    suggestions: settings.suggestions,
    voice: settings.voice,
    model: settings.model,
    instructions: settings.instructions,
    notebook_ids: notebookIds,
    show_launcher: settings.show_launcher,
    updated_at: new Date(),
  };
  const rows = await getDrizzleInstance()
    .insert(siteChatbots)
    .values({ site_id: siteId, ...values })
    .onConflictDoUpdate({ target: siteChatbots.site_id, set: values })
    .returning();
  const row = rows[0] ?? null;
  return { ok: true, response: await toResponse(row, siteId, await pageUrlOf(siteId), userId) };
}

/** Entfernt den Chatbot samt Zählern. Knopf und `<Website>/chat` sind danach weg (404). */
export async function removeSiteChatbot(siteId: string): Promise<boolean> {
  const db = getDrizzleInstance();
  const removed = await db
    .delete(siteChatbots)
    .where(eq(siteChatbots.site_id, siteId))
    .returning({ site_id: siteChatbots.site_id });
  await db.delete(siteChatbotUsageDaily).where(eq(siteChatbotUsageDaily.site_id, siteId));
  return removed.length > 0;
}

/**
 * Bucht eine Frage auf den heutigen Tag, aber nur unter beiden Tageslimits: je Chatbot und über
 * alle Chatbots der zahlenden Person. Ein Upsert, damit gleichzeitige Fragen das Limit je Chatbot
 * nicht überholen; die Summe je Person ist eine Momentaufnahme und darf um gleichzeitige Fragen
 * überschritten werden. `false` = Limit erreicht, nichts gebucht.
 */
export async function claimChatbotQuestion(siteId: string, ownerId: string): Promise<boolean> {
  const result = await getDrizzleInstance().execute(sql`
    INSERT INTO site_chatbot_usage_daily (site_id, day, owner_user_id, questions)
    SELECT ${siteId}::uuid, ${BERLIN_TODAY}, ${ownerId}::uuid, 1
    WHERE (
      SELECT COALESCE(SUM(questions), 0) FROM site_chatbot_usage_daily
      WHERE owner_user_id = ${ownerId}::uuid AND day = ${BERLIN_TODAY}
    ) < ${SITE_CHATBOT_LIMITS.perOwnerPerDay}
    AND (
      SELECT COALESCE(SUM(questions), 0) FROM site_chatbot_usage_daily
      WHERE day = ${BERLIN_TODAY}
    ) < ${SITE_CHATBOT_LIMITS.perInstancePerDay}
    ON CONFLICT (site_id, day) DO UPDATE
      SET questions = site_chatbot_usage_daily.questions + 1,
          owner_user_id = EXCLUDED.owner_user_id
      WHERE site_chatbot_usage_daily.questions < ${SITE_CHATBOT_LIMITS.perBotPerDay}
    RETURNING questions`);
  return result.rows.length > 0;
}

/** Eine gebuchte Frage blieb ohne Antwort aus den Quellen. */
export async function markChatbotUnanswered(siteId: string): Promise<void> {
  await getDrizzleInstance()
    .update(siteChatbotUsageDaily)
    .set({ unanswered: sql`${siteChatbotUsageDaily.unanswered} + 1` })
    .where(
      and(eq(siteChatbotUsageDaily.site_id, siteId), eq(siteChatbotUsageDaily.day, BERLIN_TODAY))
    );
}
