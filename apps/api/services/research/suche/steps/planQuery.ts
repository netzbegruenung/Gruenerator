/**
 * Step 1 of `/suche`: turn the user's message into a search plan.
 *
 * - Reformulates a vague follow-up against the conversation.
 * - Detects temporal expressions for freshness-aware reranking.
 * - Classifies the query type (definitional, comparative, news, person, …).
 * - `web` mode: 2–3 sub-queries for the document search.
 * - `deep` mode: no sub-queries — the deep web search reads whole pages from a
 *   wider candidate set by itself, and nothing downstream reads them.
 */

import { createLogger } from '../../../../utils/logger.js';
import { aiText } from '../../../ai/generate.js';
import { expandQuery } from '../../../search/QueryExpansionService.js';
import { analyzeTemporality } from '../../../search/TemporalAnalyzer.js';

import type { SucheState, QueryType } from '../types.js';

const log = createLogger('Suche:PlanQuery');

/**
 * Strip German task prefixes to extract the core search topic.
 */
const TASK_PREFIX_PATTERN =
  /^(suche|such|finde?|recherchiere?|erkläre?|erklär|zeig(?:e|t)?|erzähl(?:e|t)?|beschreibe?|nenne?|liste?|gib|was (?:ist|sind|war|waren)|wie (?:ist|sind|funktioniert)|welche?[rns]?)\s+(?:mir\s+)?(?:(?:nach|zu|über|zum|zur|für|von|die|der|das|den|dem|des|ein(?:e[mnrs]?)?|alle[ns]?)\s+)*/i;

function extractSearchTopic(query: string): string {
  const stripped = query.replace(TASK_PREFIX_PATTERN, '').trim();
  return stripped.length > 2 ? stripped : query;
}

/**
 * Classify query type using heuristics (fast, no LLM).
 */
function classifyQueryType(query: string): QueryType {
  const q = query.toLowerCase();

  // Person queries
  if (/^wer (ist|sind|war)|person|politiker|abgeordnete/i.test(q)) return 'person';

  // Comparative
  if (/vergleich|versus|vs\.?|unterschied|gegenüber/i.test(q)) return 'comparative';

  // How-to
  if (/^wie (kann|könnte|macht|geht|funktioniert)|anleitung|schritt/i.test(q)) return 'how-to';

  // News / temporal
  if (/aktuell|neueste|heute|gestern|diese woche|kürzlich|entwicklung/i.test(q)) return 'news';

  // Definitional
  if (/^was (ist|sind|bedeutet)|definition|erklär/i.test(q)) return 'definitional';

  return 'general';
}

/**
 * Format prior messages as conversation context for follow-up reformulation.
 */
function formatConversationContext(
  messages: Array<{ role: string; content: string }>
): string | null {
  if (messages.length <= 1) return null;
  const prior = messages.slice(0, -1).slice(-4);
  if (prior.length === 0) return null;
  return prior
    .map(
      (m) =>
        `${m.role === 'user' ? 'Nutzer' : 'Assistent'}: ${typeof m.content === 'string' ? m.content.substring(0, 200) : ''}`
    )
    .join('\n');
}

/**
 * Reformulate a vague follow-up query using conversation context.
 */
async function reformulateFollowUp(rawQuery: string, context: string): Promise<string> {
  try {
    const result = await aiText({
      lane: 'text_adjustment',
      system: `Schreibe die aktuelle Suchanfrage so um, dass sie eigenständig verständlich ist.
Beziehe den Gesprächskontext ein. Antworte NUR mit der reformulierten Anfrage, nichts anderes.

Gesprächsverlauf:
${context}`,
      prompt: `Aktuelle Anfrage: "${rawQuery}"`,
      // Der Hot Path einer Suche: 80 Tokens Ausgabe, der Mensch wartet. Lief
      // bis zum 29.08.2026 auf `litellm/verdigado-pro` — einem Denkmodell, das
      // 80 Tokens allein für seinen Denkblock ausgibt.
      pinned: 'standard',
      maxOutputTokens: 8000,
      temperature: 0.0,
    });
    const reformulated = result.replace(/^["']|["']$/g, '').trim();
    if (reformulated.length > 3) return reformulated;
  } catch (err: unknown) {
    log.warn(
      `[PlanQuery] Follow-up reformulation failed: ${err instanceof Error ? err.message : err}`
    );
  }
  return rawQuery;
}

export async function planQuery(state: SucheState): Promise<Partial<SucheState>> {
  const start = Date.now();
  const lastMessage = state.messages[state.messages.length - 1];
  const rawQuery =
    typeof lastMessage?.content === 'string' ? lastMessage.content : state.searchQuery || '';

  log.info(`[PlanQuery] Raw query: "${rawQuery.substring(0, 100)}"`);

  // Context-aware follow-up reformulation — ModelMessage content may be string or complex object;
  // formatConversationContext handles string content only, so cast to the expected shape
  const conversationContext = formatConversationContext(
    state.messages.map((m) => ({
      role: m.role,
      content: typeof m.content === 'string' ? m.content : JSON.stringify(m.content),
    }))
  );
  const isVagueFollowUp = conversationContext && rawQuery.split(/\s+/).length <= 10;

  let effectiveQuery = rawQuery;
  if (isVagueFollowUp) {
    effectiveQuery = await reformulateFollowUp(rawQuery, conversationContext);
    log.info(`[PlanQuery] Reformulated follow-up: "${rawQuery}" → "${effectiveQuery}"`);
  }

  const searchTopic = extractSearchTopic(effectiveQuery);
  const temporalAnalysis = analyzeTemporality(rawQuery);
  const hasTemporal = temporalAnalysis.urgency !== 'none';
  const queryType = classifyQueryType(rawQuery);

  log.info(`[PlanQuery] Type: ${queryType}, temporal: ${hasTemporal}`);

  if (state.searchMode === 'deep') {
    return {
      searchQuery: searchTopic,
      subQueries: null,
      hasTemporal,
      queryType,
      complexity: 'complex',
      queryOptimizeTimeMs: Date.now() - start,
    };
  }

  // Web mode: always generate 2-3 subqueries for multi-angle search
  let subQueries: string[] = [searchTopic];
  try {
    const expanded = await expandQuery(searchTopic);
    if (expanded.alternatives.length > 0) {
      subQueries = [searchTopic, ...expanded.alternatives];
      log.info(`[PlanQuery] Web mode: expanded to ${subQueries.length} queries`);
    }
  } catch (err: unknown) {
    log.warn(`[PlanQuery] Query expansion failed: ${err instanceof Error ? err.message : err}`);
  }

  return {
    searchQuery: searchTopic,
    subQueries: subQueries.length > 1 ? subQueries : null,
    hasTemporal,
    queryType,
    complexity: hasTemporal ? 'moderate' : 'simple',
    queryOptimizeTimeMs: Date.now() - start,
  };
}
