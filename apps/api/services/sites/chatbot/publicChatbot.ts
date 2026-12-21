/**
 * Ein Chatbot, wie die öffentlichen Seiten ihn brauchen (`routes/sites/public/sitePages.ts`): fürs
 * Zeichnen (Knopf, `/chat`, `/bot/<slug>`, Datenschutz) und für eine Frage. Beide fragen dieselbe
 * Regel (`availableChatbotRow`); das Zeichnen hält die Antwort kurz im Speicher je Worker, weil
 * jede Seitenansicht sie braucht und die Regel Notebooks in Qdrant nachsieht. Eine Frage prüft
 * immer frisch. Zwei Türen: der Chatbot einer Website über ihren Handle, ein eigenständiger über
 * seinen Slug `<name>-<kürzel>`.
 */
import { SITE_CHATBOT_MESSAGES } from '@gruenerator/contracts';
import { extractSlugSuffix } from '@gruenerator/shared/utils';
import { type SiteChatView } from '@gruenerator/sites-design/server';
import { and, eq } from 'drizzle-orm';
import { type Request, type Response } from 'express';

import { userSites } from '../../../database/schema/sites.js';
import { getDrizzleInstance } from '../../../database/services/DrizzleService.js';
import { notTrashed } from '../../../database/trash.js';
import { createLogger } from '../../../utils/logger.js';

import { type AvailableChatbot, availableChatbot, availableChatbotRow } from './botAccess.js';
import { answerChatbotQuestion } from './botAnswer.js';
import { chatbotBySlugSuffix, chatbotSlug } from './siteChatbots.js';

const log = createLogger('publicChatbot');

const VIEW_TTL_MS = 60_000;
/** A failing lookup must not be retried by every page view. */
const FAILED_TTL_MS = 30_000;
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

function viewOf(bot: AvailableChatbot): SiteChatView {
  return {
    name: bot.row.name,
    greeting: bot.row.greeting,
    suggestions: bot.row.suggestions,
    launcher: bot.row.show_launcher,
  };
}

const views = new Map<string, { view: SiteChatView | null; until: number }>();

function remember(key: string, view: SiteChatView | null, until: number): void {
  if (views.size >= VIEW_CACHE_MAX) views.clear();
  views.set(key, { view, until });
}

/**
 * What the pages of `handle` show of its Chatbot; null while it does not answer. A failing lookup
 * never breaks the page: it is logged, cached as "no Chatbot" for 30 s, and the page renders
 * without chat.
 */
export async function chatbotViewForHandle(
  handle: string,
  now: number = Date.now()
): Promise<SiteChatView | null> {
  const cached = views.get(handle);
  if (cached && cached.until > now) return cached.view;
  try {
    const bot = await chatbotOfHandle(handle);
    const view = bot ? viewOf(bot) : null;
    remember(handle, view, now + VIEW_TTL_MS);
    return view;
  } catch (err) {
    log.warn(`[publicChatbot] lookup for ${handle} failed, page renders without chat`, err);
    remember(handle, null, now + FAILED_TTL_MS);
    return null;
  }
}

/** A question posted to `<Website>/chat`. */
export async function answerForHandle(
  req: Request,
  res: Response,
  handle: string,
  siteTitle: string
): Promise<void> {
  const bot = await chatbotOfHandle(handle);
  if (!bot) return unavailable(res);
  await answerChatbotQuestion(req, res, bot, siteTitle);
}

function unavailable(res: Response): void {
  res
    .status(404)
    .set('Cache-Control', 'no-store')
    .json({ error: SITE_CHATBOT_MESSAGES.unavailable });
}

export interface StandaloneChatbot {
  bot: AvailableChatbot;
  view: SiteChatView;
  slug: string;
}

const standalone = new Map<string, { value: StandaloneChatbot | null; until: number }>();

/**
 * The standalone Chatbot at `/bot/<slug>`, when it answers; null for an unknown slug, a Chatbot of
 * a Website (those live under their Website), or one that does not answer. The lookup goes by the
 * suffix; the name part of the slug is cosmetic (`slug` of the result is the canonical one). `fresh` skips the 60 s memory (questions).
 * A failing lookup propagates: the route decides (the page answers 404, a question 503).
 */
export async function chatbotBySlug(
  slug: string,
  opts: { fresh?: boolean; now?: number } = {}
): Promise<StandaloneChatbot | null> {
  const now = opts.now ?? Date.now();
  const suffix = extractSlugSuffix(slug);
  if (!suffix) return null;
  const cached = standalone.get(suffix);
  if (!opts.fresh && cached && cached.until > now) return cached.value;
  const row = await chatbotBySlugSuffix(slug);
  const bot = row && !row.site_id ? await availableChatbotRow(row) : null;
  const value = bot ? { bot, view: viewOf(bot), slug: chatbotSlug(bot.row) } : null;
  if (standalone.size >= VIEW_CACHE_MAX) standalone.clear();
  standalone.set(suffix, { value, until: now + VIEW_TTL_MS });
  return value;
}

/** A question posted to `/bot/<slug>`; the Chatbot is looked up fresh. */
export async function answerForBot(req: Request, res: Response, slug: string): Promise<void> {
  const found = await chatbotBySlug(slug, { fresh: true });
  if (!found) return unavailable(res);
  await answerChatbotQuestion(req, res, found.bot, found.bot.row.name);
}
