/**
 * The `@deepresearch` turn, agent edition — plans, delegates, reads pages, and
 * files the result as a real Grünerator document.
 *
 * It sits IN FRONT of `deepResearchTurn` rather than replacing it: every gate
 * here returns `null`, which drops the turn into the old one-shot Linkup path.
 * A user who asked for depth therefore always gets an answer. The remaining
 * gates are all things the run genuinely needs — a key, a question, a meterable
 * user — so this path is the default whenever it can actually run.
 *
 * Three properties differ from every other turn and drive the shape:
 *
 * 1. **It runs for minutes inside the open SSE stream.** The chat says so in
 *    plain text before anything else happens, and a heartbeat keeps the
 *    connection alive; progress goes to the artifact side panel as it arrives.
 * 2. **The answer is a document, not a message.** So there is no source registry
 *    to feed and no `[N]` to reconcile — the report carries its own numbered
 *    `## Quellen` list, and the chat message is a short summary plus the link.
 * 3. **The run is not metered here.** The caller books one run for both engines
 *    before either starts and hands the booking back when neither delivered, so
 *    a run that produces nothing costs the user minutes but not Bäume — see
 *    `deepResearchQuota.ts`.
 */

import { sanitizeMentionTokens } from '@gruenerator/shared/utils';

import { DEV_BYPASS_USER_ID } from '../../../config/devAuthBypass.js';
import { env } from '../../../config/env.js';
import { createDocumentWithContent } from '../../../services/docs/DocGenerationService.js';
import { runDeepAgentResearch } from '../../../services/research/deepAgent/index.js';
import { buildNotebookScope } from '../../../services/research/deepAgent/notebookScope.js';
import { recordRunDocument } from '../../../services/research/deepAgent/runRegistry.js';
import { DEFAULT_BUDGET, PROBE_BUDGET } from '../../../services/research/deepAgent/types.js';
import { canWebSearch } from '../../../services/search/webSearch.js';
import { createLogger } from '../../../utils/logger.js';

import { sendChatWarning } from './sseHelpers.js';

import type { ChatGraphState } from '../../../agents/langgraph/ChatGraph/types.js';
import type { ResearchStep } from '../../../services/research/deepAgent/types.js';
import type { SSEWriter } from './sseHelpers.js';
import type { ResearchLogStep } from '@gruenerator/contracts';

const log = createLogger('DeepAgentTurn');

/** The subtype a generated report is filed under. `docs` is the neutral one. */
const REPORT_SUBTYPE = 'docs';

/** Keep-alive spacing while the agent works. Well under any proxy idle timeout. */
const RESEARCH_HEARTBEAT_MS = 20_000;

function toLogSteps(steps: ResearchStep[]): ResearchLogStep[] {
  return steps.map((s) => ({ id: s.id, label: s.label, status: s.status }));
}

/**
 * Strips mention artifacts from a search query before it is shown to the user
 * or handed to the research planner. The query can carry the mention in three
 * forms: a durable token `@[Label](type:id)`, its `@Label` rendering, or a
 * hand-typed `@id`. `sanitizeMentionTokens` removes the token form; the regex
 * catches the two plain forms. A research question never legitimately contains
 * an `@word`, so nothing real is lost.
 */
function stripMentionArtifacts(text: string): string {
  const noTokens = sanitizeMentionTokens(text, 'remove');
  return noTokens
    .replace(/@[A-Za-z0-9_.-]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Returns a state patch on success and `null` in every case where the turn
 * should fall through to the sourcedAnswer path — no key, no question, no
 * meterable user, or a failed run. The shared budget is NOT one of those
 * cases: the caller books it once for both engines before either starts.
 */
export async function runDeepAgentTurn(params: {
  state: ChatGraphState;
  sse: SSEWriter;
}): Promise<Partial<ChatGraphState> | null> {
  const { state, sse } = params;

  const question = stripMentionArtifacts(state.searchQuery?.trim() ?? '');
  const userId = state.agentConfig?.userId ?? '';

  // Der Worker-Host, seit 21.08.2026 Cortecs statt Scaleway. Er ist der
  // richtige Prüfstein, weil der Worker die überwältigende Mehrheit der
  // Modellaufrufe eines Laufs macht — der Lead holt sich seinen Schlüssel in
  // `leadModel()`. Was dieses Gate NICHT sieht: ein leeres Cortecs-Guthaben,
  // das erst auf der Leitung als 401 auftaucht.
  if (!env.CORTECS_API_KEY) {
    log.info('[DeepAgent] Kein CORTECS_API_KEY — der alte Pfad übernimmt');
    return null;
  }
  // Without a search engine a run would spend minutes finding nothing.
  if (!canWebSearch({ query: question, maxResults: 1 })) {
    log.info('[DeepAgent] Keine Websuche konfiguriert — der alte Pfad übernimmt');
    return null;
  }
  if (question.length === 0) {
    log.warn('[DeepAgent] Keine Recherchefrage — der alte Pfad übernimmt');
    return null;
  }
  // No user means no meter, and an unmetered multi-minute run is worse than a
  // cheaper answer.
  if (!userId) {
    log.warn('[DeepAgent] Keine userId — nicht abrechenbar, der alte Pfad übernimmt');
    return null;
  }

  // Local runs through the dev auth bypass get the probe budget: the bypass is
  // refused outright in production, so this cannot shorten a real research.
  const budget =
    env.NODE_ENV === 'development' && userId === DEV_BYPASS_USER_ID ? PROBE_BUDGET : DEFAULT_BUDGET;

  const logId = `research-${Date.now()}`;
  const locale = state.userLocale === 'de-AT' ? 'de-AT' : 'de-DE';
  const started = Date.now();

  // Said in the chat itself, not only as a progress event: this turn takes
  // minutes, and a silent stream reads as a hung request. No number: logged
  // runs finished in ~80s (#6697), so a fixed "ten to fifteen minutes" was a
  // lie in both directions.
  sse.send('text_delta', {
    text: `Ich recherchiere jetzt gründlich zu „${question}". Das kann eine Weile dauern — den Fortschritt siehst du nebenan, am Ende bekommst du einen Bericht als Dokument.\n\n`,
  });
  sse.send('research_log_start', { id: logId, title: `Recherche: ${question}` });

  // The party corpora plus whatever notebooks this turn already had in hand.
  // Nothing is resolved here — the personal notebooks arrive as document ids the
  // controller already checked ownership for.
  const notebookScope = buildNotebookScope(state, locale, userId);

  // A quarter of an hour of open stream, and the quiet stretches inside it are
  // long: one model turn without a tool call, or the whole wrap-up leg, emits
  // no step at all. An empty `research_log_update` merges nothing into the
  // panel (every field but `id` is optional) and is here purely so neither the
  // proxy nor the client mistakes a working run for a hung one.
  const heartbeat = setInterval(
    () => sse.send('research_log_update', { id: logId }),
    RESEARCH_HEARTBEAT_MS
  );
  if (typeof heartbeat.unref === 'function') heartbeat.unref();

  let result;
  try {
    result = await runDeepAgentResearch({
      question,
      locale,
      // The last resort, not the research deadline: the agent owns `hardMs`
      // itself and needs `wrapUpMs` on top of it to still write the report.
      // Cutting at `hardMs` here is what turned a finished body of research
      // into a fragment on 11.08.2026.
      signal: AbortSignal.timeout(budget.hardMs + budget.wrapUpMs),
      budget,
      ...(notebookScope ? { notebookScope } : {}),
      userId,
      progress: {
        onPlan: (steps) => sse.send('research_log_update', { id: logId, plan: toLogSteps(steps) }),
        onStep: (step) => sse.send('research_log_update', { id: logId, steps: toLogSteps([step]) }),
      },
    });
  } catch (error) {
    log.error(`[DeepAgent] Lauf fehlgeschlagen: ${String(error)}`);
    result = null;
  } finally {
    clearInterval(heartbeat);
  }

  if (!result) {
    sse.send('research_log_update', { id: logId, status: 'failed' });
    sendChatWarning(sse, 'deep_agent_failed');
    // The booking is the caller's and still stands, so the old path runs on it.
    return null;
  }

  let document;
  try {
    document = await createDocumentWithContent(
      result.title,
      result.markdown,
      REPORT_SUBTYPE,
      userId,
      'chat'
    );
  } catch (error) {
    // The research succeeded and only the filing failed — nothing to hand over,
    // so the old path answers on the same booking instead.
    log.error(`[DeepAgent] Dokument konnte nicht angelegt werden: ${String(error)}`);
    sse.send('research_log_update', { id: logId, status: 'failed' });
    sendChatWarning(sse, 'deep_agent_failed');
    return null;
  }

  // Closes the loop for the registry: a finished run points at the document its
  // report became, so an operator looking at an old thread id lands on the
  // result instead of a bare row. Fails soft, like the rest of the registry.
  await recordRunDocument(result.threadId, document.id);

  const url = `/office/${document.id}`;

  sse.send('research_log_update', {
    id: logId,
    status: 'done',
    documentUrl: url,
    documentId: document.id,
  });
  sse.send('document_created', {
    documentId: document.id,
    title: result.title,
    subtype: REPORT_SUBTYPE,
    url,
  });

  log.info(
    `[DeepAgent] Bericht für ${userId}: ${result.markdown.length} Zeichen, ${result.sources.length} Quellen, ${Math.round((Date.now() - started) / 1000)}s${result.partial ? ' (Teilbericht)' : ''}`
  );

  const note = result.partial
    ? '\n\n_Hinweis: Die Recherche wurde vorzeitig beendet — der Bericht ist ein Zwischenstand._'
    : '';

  return {
    // Reuses the field the old path sets, so everything downstream already
    // knows "an answer exists, do not synthesise again".
    deepResearchAnswer: `${result.summary}${note}`,
    searchCount: result.sources.length,
    searchTimeMs: Date.now() - started,
  };
}
