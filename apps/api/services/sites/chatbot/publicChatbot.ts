/**
 * Der Chatbot einer veröffentlichten Website, wie die öffentlichen Seiten ihn brauchen
 * (`routes/sites/public/sitePages.ts`): fürs Zeichnen (Knopf, `/chat`, Datenschutz) und für eine
 * Frage. Beide fragen dieselbe Regel (`availableChatbot`); das Zeichnen hält die Antwort kurz
 * im Speicher je Worker, weil jede Seitenansicht sie braucht und die Regel Notebooks in Qdrant
 * nachsieht. Eine Frage prüft immer frisch.
 */
import { SITE_CHATBOT_MESSAGES } from '@gruenerator/contracts';
import { type SiteChatView } from '@gruenerator/sites-design/server';
import { and, eq } from 'drizzle-orm';
import { type Request, type Response } from 'express';

import { userSites } from '../../../database/schema/sites.js';
import { getDrizzleInstance } from '../../../database/services/DrizzleService.js';
import { notTrashed } from '../../../database/trash.js';

import { type AvailableChatbot, availableChatbot } from './botAccess.js';
import { answerChatbotQuestion } from './botAnswer.js';

const VIEW_TTL_MS = 60_000;
const VIEW_CACHE_MAX = 5_000;

async function siteIdOf(handle: string): Promise<string | null> {
  const rows = await getDrizzleInstance()
    .select({ id: userSites.id })
    .from(userSites)
    .where(and(eq(userSites.subdomain, handle), notTrashed(userSites)))
    .limit(1);
  return rows[0]?.id ?? null;
}

async function chatbotOfHandle(handle: string): Promise<AvailableChatbot | null> {
  const siteId = await siteIdOf(handle);
  return siteId ? availableChatbot(siteId) : null;
}

const views = new Map<string, { view: SiteChatView | null; until: number }>();

/** What the pages of `handle` show of its Chatbot; null while it does not answer. */
export async function chatbotViewForHandle(
  handle: string,
  now: number = Date.now()
): Promise<SiteChatView | null> {
  const cached = views.get(handle);
  if (cached && cached.until > now) return cached.view;
  const bot = await chatbotOfHandle(handle);
  const view = bot
    ? {
        name: bot.row.name,
        greeting: bot.row.greeting,
        suggestions: bot.row.suggestions,
        launcher: bot.row.show_launcher,
      }
    : null;
  if (views.size >= VIEW_CACHE_MAX) views.clear();
  views.set(handle, { view, until: now + VIEW_TTL_MS });
  return view;
}

/** A question posted to `<Website>/chat`. */
export async function answerForHandle(
  req: Request,
  res: Response,
  handle: string,
  siteTitle: string
): Promise<void> {
  const bot = await chatbotOfHandle(handle);
  if (!bot) {
    res
      .status(404)
      .set('Cache-Control', 'no-store')
      .json({ error: SITE_CHATBOT_MESSAGES.unavailable });
    return;
  }
  await answerChatbotQuestion(req, res, bot, siteTitle);
}
