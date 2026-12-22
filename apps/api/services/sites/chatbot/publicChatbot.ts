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
import { answerChatbotQuestion, recordChatbotVoteRequest } from './botAnswer.js';
import { signChatbotToken } from './botToken.js';
import { chatbotAppearance, chatbotBySlugSuffix, chatbotSlug } from './siteChatbots.js';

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

async function siteTitleOf(siteId: string | null): Promise<string | null> {
  if (!siteId) return null;
  const rows = await getDrizzleInstance()
    .select({ title: userSites.site_title })
    .from(userSites)
    .where(and(eq(userSites.id, siteId), notTrashed(userSites)))
    .limit(1);
  return rows[0]?.title ?? null;
}

async function chatbotOfHandle(handle: string): Promise<AvailableChatbot | null> {
  const siteId = await siteIdOf(handle);
  return siteId ? availableChatbot(siteId) : null;
}

function viewOf(bot: AvailableChatbot): SiteChatView {
  const look = chatbotAppearance(bot.row);
  return {
    name: bot.row.name,
    greeting: bot.row.greeting,
    suggestions: bot.row.suggestions,
    launcher: bot.row.show_launcher,
    contact: bot.row.contact_url || null,
    accent: look.accent,
    launcherLabel: look.launcher_label,
    launcherSide: look.launcher_side,
    bubble: look.launcher_bubble,
  };
}

/** The cached view has no token (it lives 60 s, a token 24 h and is signed per page). */
interface CachedView {
  view: SiteChatView | null;
  id: string | null;
  until: number;
}

const views = new Map<string, CachedView>();

function remember(key: string, entry: CachedView): void {
  if (views.size >= VIEW_CACHE_MAX) views.clear();
  views.set(key, entry);
}

function withToken(entry: CachedView, now: number): SiteChatView | null {
  return entry.view && entry.id ? { ...entry.view, token: signChatbotToken(entry.id, now) } : null;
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
  if (cached && cached.until > now) return withToken(cached, now);
  try {
    const bot = await chatbotOfHandle(handle);
    const entry = {
      view: bot ? viewOf(bot) : null,
      id: bot?.row.id ?? null,
      until: now + VIEW_TTL_MS,
    };
    remember(handle, entry);
    return withToken(entry, now);
  } catch (err) {
    log.warn(`[publicChatbot] lookup for ${handle} failed, page renders without chat`, err);
    remember(handle, { view: null, id: null, until: now + FAILED_TTL_MS });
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
  /** With a fresh page token. */
  view: SiteChatView;
  slug: string;
  /** Title of its Website for a Chatbot that sits on one; null for a standalone Chatbot. */
  siteTitle: string | null;
}

const standalone = new Map<
  string,
  { value: Omit<StandaloneChatbot, 'view'> | null; until: number }
>();

/**
 * The Chatbot at `/bot/<slug>`, when it answers (standalone, or one of a Website under the same
 * availability rule, published-Website check included); null for an unknown slug or one that
 * does not answer. The lookup goes by the suffix; the name part of the slug is cosmetic (`slug`
 * of the result is the canonical one). `fresh` skips the 60 s memory (questions). A failing
 * lookup propagates: the route decides (the page answers 503, a question too).
 */
export async function chatbotBySlug(
  slug: string,
  opts: { fresh?: boolean; now?: number } = {}
): Promise<StandaloneChatbot | null> {
  const now = opts.now ?? Date.now();
  const suffix = extractSlugSuffix(slug);
  if (!suffix) return null;
  const cached = standalone.get(suffix);
  let value: Omit<StandaloneChatbot, 'view'> | null;
  if (!opts.fresh && cached && cached.until > now) {
    value = cached.value;
  } else {
    const row = await chatbotBySlugSuffix(slug);
    const bot = await availableChatbotRow(row);
    value = bot
      ? { bot, slug: chatbotSlug(bot.row), siteTitle: await siteTitleOf(bot.row.site_id) }
      : null;
    if (standalone.size >= VIEW_CACHE_MAX) standalone.clear();
    standalone.set(suffix, { value, until: now + VIEW_TTL_MS });
  }
  return value
    ? { ...value, view: { ...viewOf(value.bot), token: signChatbotToken(value.bot.row.id, now) } }
    : null;
}

/** What `/bot/<slug>` renders and frames: the view with its token, and who may embed it. */
export async function botPageBySlug(
  slug: string
): Promise<{ view: SiteChatView; slug: string; embedOrigins: string[] } | null> {
  const found = await chatbotBySlug(slug);
  return found
    ? { view: found.view, slug: found.slug, embedOrigins: found.bot.row.embed_origins }
    : null;
}

/** A question posted to `/bot/<slug>`; the Chatbot is looked up fresh. */
export async function answerForBot(req: Request, res: Response, slug: string): Promise<void> {
  const found = await chatbotBySlug(slug, { fresh: true });
  if (!found) return unavailable(res);
  await answerChatbotQuestion(req, res, found.bot, found.siteTitle);
}

/** A thumb posted to `<Website>/chat/vote`. */
export async function voteForHandle(req: Request, res: Response, handle: string): Promise<void> {
  const bot = await chatbotOfHandle(handle);
  if (!bot) return unavailable(res);
  await recordChatbotVoteRequest(req, res, bot);
}

/** A thumb posted to `/bot/<slug>/vote`; the Chatbot is looked up fresh. */
export async function voteForBot(req: Request, res: Response, slug: string): Promise<void> {
  const found = await chatbotBySlug(slug, { fresh: true });
  if (!found) return unavailable(res);
  await recordChatbotVoteRequest(req, res, found.bot);
}
