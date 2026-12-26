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
  siteChatbotTrialSchema,
} from '@gruenerator/contracts';
import { type ModelMessage } from 'ai';

import { handleNotebookStream } from '../../../routes/chat/notebookStreamCore.js';
import {
  type SSEEventPayloads,
  type SSEEventType,
  SSEWriter,
} from '../../../routes/chat/services/sseHelpers.js';
import {
  containsPromptLeakage,
  LEAKAGE_MARKER_MAX_LENGTH,
  screenInput,
} from '../../../routes/gruenomat/topicGuard.js';
import { createLogger } from '../../../utils/logger.js';
import { runWithUsageContext } from '../../../utils/usageContext.js';

import { type AvailableChatbot } from './botAccess.js';
import { mostlyUnhelpful, notifyChatbotAttention } from './botAttention.js';
import {
  acquireBotSlot,
  consumeOwnerTrial,
  consumeVisitorQuestion,
  consumeVisitorVote,
  releaseBotSlot,
} from './botLimits.js';
import { blockedMessage, buildBotSystemPrompt, noAnswerMessage } from './botPrompt.js';
import { checkChatbotToken, signChatbotToken } from './botToken.js';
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
 * Only a page that carries a token for THIS Chatbot asks. A genuine token that ran out a short
 * while ago is answered with a fresh one beside the refusal, so the visitor's page asks again
 * instead of telling them to reload. Returns whether the request may go on.
 */
function acceptToken(req: Request, res: Response, chatbotId: string): boolean {
  const check = checkChatbotToken(field(req.body, 'token'), chatbotId);
  if (check === 'valid') return true;
  const body =
    check === 'renewable'
      ? { error: CHATBOT_MESSAGES.token, token: signChatbotToken(chatbotId) }
      : { error: CHATBOT_MESSAGES.token };
  res.status(403).set('Cache-Control', 'no-store').json(body);
  return false;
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
  /** Only in the owner's trial run: the notebook the source comes from. */
  notebook?: string;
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

/**
 * Title, quote and public link only: never document ids, file names or notebook names. The
 * owner's trial run (`owner`) adds the notebook name, so she sees where an answer came from.
 */
export function visitorCitations(citations: unknown, owner = false): VisitorCitation[] {
  if (!Array.isArray(citations)) return [];
  return citations.map((c) => {
    const url = text(field(c, 'source_url'));
    const notebook = text(field(c, 'collection_name'));
    return {
      index: text(field(c, 'index')),
      document_title: text(field(c, 'document_title')),
      cited_text: plainQuote(text(field(c, 'quote')) || text(field(c, 'cited_text'))),
      source_url: HTTP_URL.test(url) ? url : null,
      ...(owner && notebook && { notebook }),
    };
  });
}

/** What the visitor's status line says while the Chatbot searches and writes. */
export const VISITOR_PROGRESS = {
  searching: 'Suche in den Unterlagen …',
  writing: 'Schreibe Antwort …',
} as const;

/**
 * A sentence ends at `.`, `!`, `?` or `…` — with closing quotes, brackets and the citation
 * markers the prompt puts after the punctuation (`…ein.[1] `) — or at a line break.
 */
const SENTENCE_END = /[.!?…]["'“”»)]*(?:\[\d+\])*\s+|\n+/g;

/** One or two digits right before the end of a string: `30`, `3`, never `2028`. */
const ORDINAL_TAIL = /(?:^|\D)\d{1,2}$/;

/**
 * The end of the last whole sentence in `text[from, to)`, or `from` when there is none. A full
 * stop after a one- or two-digit number is an ordinal (`30. Juni`, `3. Platz`), not the end of a
 * sentence; after a year (`2028.`) it is.
 */
export function lastSentenceEnd(text: string, from: number, to: number): number {
  let end = from;
  SENTENCE_END.lastIndex = from;
  for (let m = SENTENCE_END.exec(text); m && m.index < to; m = SENTENCE_END.exec(text)) {
    const after = m.index + m[0].length;
    if (after > to) break;
    if (text[m.index] === '.' && ORDINAL_TAIL.test(text.slice(Math.max(0, m.index - 3), m.index)))
      continue;
    end = after;
  }
  return end;
}

/**
 * The stream a visitor receives. The notebook core reports search steps, queries, warnings and
 * the owner's raw sources; a public page gets two fixed status lines, the answer text, its
 * sources cut down by `visitorCitations`, and the error text. Everything else is dropped here,
 * at the boundary.
 *
 * The answer goes out sentence by sentence, never a word the leak check has not seen: a stretch
 * is released only when the whole text so far passes `containsPromptLeakage` AND at least
 * `LEAKAGE_MARKER_MAX_LENGTH` characters follow it. A marker overlapping a released stretch would
 * then lie wholly inside the checked text and would have stopped the release. After a hit nothing
 * more goes out; the core's final check replaces the answer in `completion`.
 */
export class VisitorSSE extends SSEWriter {
  private draft = '';
  private released = 0;
  private leaked = false;
  private readonly owner: boolean;
  /**
   * An answer went out and cites nothing: the notebooks do not cover the question. Stays false
   * when no answer went out at all (model down, visitor gone), which says nothing about them.
   */
  answeredWithoutSource = false;

  constructor(res: Response, opts: { owner?: boolean } = {}) {
    SSEWriter.initHeaders(res);
    super(res);
    this.owner = opts.owner ?? false;
  }

  private release(): void {
    if (this.leaked) return;
    if (containsPromptLeakage(this.draft)) {
      this.leaked = true;
      return;
    }
    const end = lastSentenceEnd(
      this.draft,
      this.released,
      this.draft.length - LEAKAGE_MARKER_MAX_LENGTH
    );
    if (end <= this.released) return;
    this.sendRaw('text_delta', { text: this.draft.slice(this.released, end) });
    this.released = end;
  }

  override send<T extends SSEEventType>(event: T, data: SSEEventPayloads[T]): void {
    if (event === 'search_start') {
      this.sendRaw(event, { message: VISITOR_PROGRESS.searching });
    } else if (event === 'response_start') {
      this.sendRaw(event, { message: VISITOR_PROGRESS.writing });
    } else if (event === 'text_delta') {
      this.draft += text(field(data, 'text'));
      this.release();
    } else if (event === 'completion') {
      const answer = text(field(data, 'answer'));
      const citations = visitorCitations(field(data, 'citations'), this.owner);
      this.answeredWithoutSource = citations.length === 0;
      // The page shows `completion.answer` in the end either way (with renumbered citations);
      // a text delta is only owed when nothing went out before.
      if (answer !== '' && this.released === 0) this.sendRaw('text_delta', { text: answer });
      this.sendRaw(event, { answer, citations });
    } else if (event === 'error') {
      this.sendRaw(event, { error: text(field(data, 'error')) || CHATBOT_MESSAGES.unavailable });
    }
  }
}

/** Eine fertige Antwort ohne Modell (abgewiesene Frage), im selben Format wie eine echte. */
function answerWithoutModel(res: Response, answer: string, owner = false): void {
  const sse = new VisitorSSE(res, { owner });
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
  // First, before any limit or model work.
  if (!acceptToken(req, res, bot.row.id)) return;
  const parsed = publicSiteChatbotQuestionSchema.safeParse(req.body);
  if (!parsed.success) return reject(res, 400, CHATBOT_MESSAGES.invalid);
  const { question, history, simple } = parsed.data;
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

  // Before the daily claim: a question turned away for a full house costs no quota.
  const slot = await acquireBotSlot(chatbotId);
  if (slot === 'unavailable') return reject(res, 503, CHATBOT_MESSAGES.unavailable);
  if (slot === 'busy') return reject(res, 429, CHATBOT_MESSAGES.botMinute);
  try {
    if (!(await claimChatbotQuestion(chatbotId, bot.ownerId))) {
      void notifyChatbotAttention(bot, 'day_limit');
      return reject(res, 429, CHATBOT_MESSAGES.botDay);
    }

    const { answeredWithoutSource } = await streamBotAnswer(
      req,
      res,
      bot,
      siteTitle,
      question,
      history,
      {
        usageUserId: bot.ownerId,
        simple,
      }
    );
    // Without a single valid source the model did not answer from the notebooks, even when it
    // wrote its own "kann ich nicht beantworten" instead of the fixed no-results message.
    if (answeredWithoutSource) {
      await markChatbotUnanswered(chatbotId).catch((err: unknown) =>
        log.warn('[siteChatbot] could not count an unanswered question', err)
      );
    }
  } finally {
    await releaseBotSlot(chatbotId);
  }
}

/**
 * Search and answer, the same for a visitor and the owner's trial run. Usage is booked to
 * `usageUserId`: the owner for a visitor (who has no account), the person trying it in the editor.
 * The notebooks are searched as the owner, who released them.
 */
export async function streamBotAnswer(
  req: Request,
  res: Response,
  bot: AvailableChatbot,
  siteTitle: string | null,
  question: string,
  history: readonly PublicSiteChatbotTurn[],
  opts: { usageUserId: string; owner?: boolean; simple: boolean }
): Promise<VisitorSSE> {
  const chatbotId = bot.row.id;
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
  const sse = new VisitorSSE(res, { owner: opts.owner ?? false });
  await runWithUsageContext({ req: { user: { id: opts.usageUserId } }, feature: 'sites' }, () =>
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
        simple: opts.simple,
      }),
      noResultsMessage: noAnswerMessage(bot.row.voice),
      // One hit can be the whole answer: all fixed answers of an owner are a single document.
      minResultsForGeneration: 1,
      rewriteFollowUp: true,
      emitEvidenceWarning: false,
      untraced: true,
      noReasoning: true,
      sse,
    })
  );
  return sse;
}

/**
 * Eine Probefrage der Inhaber*in im Editor (`POST /api/chatbots/:id/try`): dieselbe Antwort wie
 * für Besucher*innen, aber ohne Seiten-Zeichen und ohne Besucherlimits; es zählt nur ein eigenes
 * Kontingent je Person, und die Nutzung bucht auf sie. Nichts davon landet in den Tageszählern.
 */
export async function answerChatbotTrial(
  req: Request,
  res: Response,
  bot: AvailableChatbot,
  siteTitle: string | null,
  userId: string
): Promise<void> {
  const parsed = siteChatbotTrialSchema.safeParse(req.body);
  if (!parsed.success) return reject(res, 400, CHATBOT_MESSAGES.invalid);
  const verdict = await consumeOwnerTrial(userId);
  if (verdict === 'unavailable') return reject(res, 503, CHATBOT_MESSAGES.unavailable);
  if (verdict !== 'ok') return reject(res, 429, CHATBOT_MESSAGES.trialLimit);
  const { question, history, simple } = parsed.data;
  const screen = screenInput(question);
  if (screen.blocked) return answerWithoutModel(res, blockedMessage(bot.row.voice), true);
  await streamBotAnswer(req, res, bot, siteTitle, question, history, {
    usageUserId: userId,
    owner: true,
    simple,
  });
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
  if (!acceptToken(req, res, bot.row.id)) return;
  const parsed = publicSiteChatbotVoteSchema.safeParse(req.body);
  if (!parsed.success) return reject(res, 400, CHATBOT_MESSAGES.invalid);
  const verdict = await consumeVisitorVote(bot.row.id, req.ip ?? 'unknown');
  if (verdict === 'unavailable') return reject(res, 503, CHATBOT_MESSAGES.unavailable);
  if (verdict === 'limit') return reject(res, 429, CHATBOT_MESSAGES.voteLimit);
  const today = await recordChatbotVote(bot.row.id, bot.ownerId, parsed.data.vote);
  if (mostlyUnhelpful(today.helpful, today.not_helpful))
    void notifyChatbotAttention(bot, 'unhelpful');
  res.status(204).set('Cache-Control', 'no-store').end();
}
