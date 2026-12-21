/**
 * Eine Frage an den Chatbot einer Website, von der Website selbst gestellt (`POST <Website>/chat`,
 * `routes/sites/public/sitePages.ts`). Antwortet als SSE-Strom wie der Grün-O-Mat
 * (`text_delta`, `completion`, `error`), aber aus den Notebooks der Inhaber*in, auf ihre Kosten
 * und ohne irgendetwas von der Frage zu speichern oder zu protokollieren.
 */
import {
  type PublicSiteChatbotTurn,
  SITE_CHATBOT_MESSAGES,
  type SiteChatbotModel,
  publicSiteChatbotQuestionSchema,
  publicSiteChatbotVoteSchema,
} from '@gruenerator/contracts';
import { type ModelMessage } from 'ai';

import { handleNotebookStream } from '../../../routes/chat/notebookStreamCore.js';
import {
  type SSEEventPayloads,
  type SSEEventType,
  SSEWriter,
} from '../../../routes/chat/services/sseHelpers.js';
import { containsPromptLeakage, screenInput } from '../../../routes/gruenomat/topicGuard.js';
import { createLogger } from '../../../utils/logger.js';
import { runWithUsageContext } from '../../../utils/usageContext.js';

import { type AvailableChatbot } from './botAccess.js';
import { consumeVisitorQuestion, consumeVisitorVote } from './botLimits.js';
import { blockedMessage, buildBotSystemPrompt, noAnswerMessage } from './botPrompt.js';
import { verifyChatbotToken } from './botToken.js';
import { claimChatbotQuestion, markChatbotUnanswered, recordChatbotVote } from './siteChatbots.js';

import type { Request, Response } from 'express';

const log = createLogger('siteChatbot');

/**
 * Wahl der Inhaber*in → Lane in `AVAILABLE_MODELS`. Jede fällt vor dem ersten Token auf Gemma 4
 * zurück (Ausweich der Route bzw. von `hetzner-bienenelfe`).
 */
export const SITE_CHATBOT_MODEL_LANES: Record<SiteChatbotModel, string> = {
  gemma_balanced: 'gruenerator-medium',
  gemma_eco: 'gruenerator-small',
  mistral_nano: 'gruenerator-speed',
  bienenelfe: 'hetzner-bienenelfe',
};

const CHATBOT_MESSAGES = SITE_CHATBOT_MESSAGES;

function reject(res: Response, status: number, error: string): void {
  res.status(status).set('Cache-Control', 'no-store').json({ error });
}

/**
 * A source as the visitor's page shows it, in the field names of a notebook citation so the
 * chat's own source cards read it (`notebookCitationSchema`).
 */
export interface VisitorCitation {
  index: string;
  document_title: string;
  cited_text: string;
  source_url: string | null;
}

const QUOTE_MAX = 300;
const HTTP_URL = /^https?:\/\//i;

function field(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)[key]
    : null;
}

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

/** Chunks are structured Markdown; a visitor sees the quote as plain text. */
function plainQuote(quote: string): string {
  return quote
    .replace(/(^|\s)#{1,6}\s+/g, '$1')
    .replace(/\*\*|__/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, QUOTE_MAX);
}

/** Title, quote and public link only: never document ids, file names or notebook names. */
export function visitorCitations(citations: unknown): VisitorCitation[] {
  if (!Array.isArray(citations)) return [];
  return citations.map((c) => {
    const url = text(field(c, 'source_url'));
    return {
      index: text(field(c, 'index')),
      document_title: text(field(c, 'document_title')),
      cited_text: plainQuote(text(field(c, 'quote')) || text(field(c, 'cited_text'))),
      source_url: HTTP_URL.test(url) ? url : null,
    };
  });
}

/**
 * The stream a visitor receives. The notebook core reports search steps, queries, warnings and
 * the owner's raw sources; a public page gets the answer text, its sources cut down by
 * `visitorCitations`, and the error text. Everything else is dropped here, at the boundary.
 */
export class VisitorSSE extends SSEWriter {
  constructor(res: Response) {
    SSEWriter.initHeaders(res);
    super(res);
  }

  override send<T extends SSEEventType>(event: T, data: SSEEventPayloads[T]): void {
    if (event === 'text_delta') {
      // Nothing streams to the visitor: a half-written answer could still carry a leaked
      // instruction that only the final leak check catches. The deltas stay unsent; the checked
      // final text goes out once, with `completion`.
      return;
    } else if (event === 'completion') {
      const answer = text(field(data, 'answer'));
      if (answer !== '') this.sendRaw('text_delta', { text: answer });
      this.sendRaw(event, {
        answer,
        citations: visitorCitations(field(data, 'citations')),
      });
    } else if (event === 'error') {
      this.sendRaw(event, { error: text(field(data, 'error')) || CHATBOT_MESSAGES.unavailable });
    }
  }
}

/** Eine fertige Antwort ohne Modell (abgewiesene Frage), im selben Format wie eine echte. */
function answerWithoutModel(res: Response, answer: string): void {
  const sse = new VisitorSSE(res);
  sse.send('text_delta', { text: answer });
  sse.send('completion', { answer, citations: [] });
  sse.end();
}

/**
 * The turns of an earlier conversation, as the visitor's browser sends them (#6811). A visitor
 * controls every word, the "assistant" turns included, so each text goes through the same screen
 * as a question, and the answers also through the leak check. One bad turn drops the whole
 * history: the question is then answered on its own, never with a half-trusted context. Returns
 * the model messages; the texts are never logged.
 */
export function historyMessages(history: readonly PublicSiteChatbotTurn[]): ModelMessage[] {
  const clean = history.every(
    (turn) =>
      !screenInput(turn.question).blocked &&
      !screenInput(turn.answer).blocked &&
      !containsPromptLeakage(turn.answer)
  );
  if (!clean) return [];
  return history.flatMap((turn): ModelMessage[] => [
    { role: 'user', content: turn.question },
    { role: 'assistant', content: turn.answer },
  ]);
}

export async function answerChatbotQuestion(
  req: Request,
  res: Response,
  bot: AvailableChatbot,
  siteTitle: string | null
): Promise<void> {
  // First, before any limit or model work: only a page that carries a token for THIS Chatbot asks.
  if (!verifyChatbotToken(field(req.body, 'token'), bot.row.id)) {
    return reject(res, 403, CHATBOT_MESSAGES.token);
  }
  const parsed = publicSiteChatbotQuestionSchema.safeParse(req.body);
  if (!parsed.success) return reject(res, 400, CHATBOT_MESSAGES.invalid);
  const { question, history } = parsed.data;
  const chatbotId = bot.row.id;

  const visitor = await consumeVisitorQuestion(chatbotId, req.ip ?? 'unknown');
  if (visitor === 'unavailable') return reject(res, 503, CHATBOT_MESSAGES.unavailable);
  if (visitor === 'minute') return reject(res, 429, CHATBOT_MESSAGES.visitorMinute);
  if (visitor === 'botMinute') return reject(res, 429, CHATBOT_MESSAGES.botMinute);
  if (visitor === 'day') return reject(res, 429, CHATBOT_MESSAGES.visitorDay);

  // Deliberately no question text in the log: the Chatbot stores nothing of what visitors ask.
  const screen = screenInput(question);
  if (screen.blocked) {
    log.info(`[siteChatbot] ${chatbotId}: question blocked (${screen.reason})`);
    return answerWithoutModel(res, blockedMessage(bot.row.voice));
  }

  if (!(await claimChatbotQuestion(chatbotId, bot.ownerId))) {
    return reject(res, 429, CHATBOT_MESSAGES.botDay);
  }

  const earlier = historyMessages(history);
  if (earlier.length === 0 && history.length > 0) {
    log.info(`[siteChatbot] ${chatbotId}: history dropped (blocked turn)`);
  }
  // Own notebooks search as one scope under the first, released system notebooks join it; with
  // system notebooks alone the core's multi-collection path searches exactly those.
  const sources =
    bot.notebookIds.length > 0
      ? {
          collectionId: bot.notebookIds[0],
          scopeNotebookIds: bot.notebookIds,
          ...(bot.systemNotebookIds.length > 0 && {
            scopeSystemNotebookIds: bot.systemNotebookIds,
          }),
        }
      : { collectionIds: bot.systemNotebookIds };
  const noAnswer = noAnswerMessage(bot.row.voice);
  // Usage is booked to the person who released the notebooks; the visitor has no account.
  const result = await runWithUsageContext(
    { req: { user: { id: bot.ownerId } }, feature: 'sites' },
    () =>
      handleNotebookStream({
        req,
        res,
        messages: [...earlier, { role: 'user', content: question }],
        ...sources,
        userId: bot.ownerId,
        mode: 'fast',
        model: SITE_CHATBOT_MODEL_LANES[bot.row.model],
        systemPromptOverride: buildBotSystemPrompt({
          botName: bot.row.name,
          siteTitle,
          voice: bot.row.voice,
          instructions: bot.row.instructions,
        }),
        noResultsMessage: noAnswer,
        minResultsForGeneration: 2,
        emitEvidenceWarning: false,
        untraced: true,
        sse: new VisitorSSE(res),
      })
  );
  // Without a single valid source the model did not answer from the notebooks, even when it wrote
  // its own "kann ich nicht beantworten" instead of the fixed no-results message.
  if (!result || result.citations.length === 0) {
    await markChatbotUnanswered(chatbotId).catch((err: unknown) =>
      log.warn('[siteChatbot] could not count an unanswered question', err)
    );
  }
}

/**
 * Ein Daumen unter einer Antwort (`POST <Chat-Adresse>/vote`). Gleiche Zeichenprüfung und
 * Adress-Begrenzung wie die Frage, zählt aber nie als Frage und speichert nur den Tageszähler.
 */
export async function recordChatbotVoteRequest(
  req: Request,
  res: Response,
  bot: AvailableChatbot
): Promise<void> {
  if (!verifyChatbotToken(field(req.body, 'token'), bot.row.id)) {
    return reject(res, 403, CHATBOT_MESSAGES.token);
  }
  const parsed = publicSiteChatbotVoteSchema.safeParse(req.body);
  if (!parsed.success) return reject(res, 400, CHATBOT_MESSAGES.invalid);
  const verdict = await consumeVisitorVote(bot.row.id, req.ip ?? 'unknown');
  if (verdict === 'unavailable') return reject(res, 503, CHATBOT_MESSAGES.unavailable);
  if (verdict === 'limit') return reject(res, 429, CHATBOT_MESSAGES.voteLimit);
  await recordChatbotVote(bot.row.id, bot.ownerId, parsed.data.vote);
  res.status(204).set('Cache-Control', 'no-store').end();
}
