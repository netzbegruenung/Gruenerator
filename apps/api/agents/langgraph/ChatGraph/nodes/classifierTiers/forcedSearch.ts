/**
 * "Refine the query, then search": what a turn with a chosen source gets when
 * its tier has already decided the intent.
 */

import { isAgenticLoopEnabled } from '../../../../../routes/chat/services/agenticLoop/flags.js';
import { createLogger } from '../../../../../utils/logger.js';
import { forcedSearchFilters } from '../classifierFilters.js';
import { extractSearchTopic } from '../classifierHeuristics.js';
import { refineSearchQuery } from '../queryRefineResolver.js';

import type { ChatGraphState, GatherSource } from '../../types.js';

const log = createLogger('ChatGraph:Classifier');

/**
 * Helper for the "refine the query, then search" blocks: @notebook and the
 * attachment + default-notebook path, and — through `classifyPickedMaterial`,
 * which hands the turn to the loop — @dokumentchat, @document, @wolke, @connect
 * and notebook sources.
 *
 * Everything that must hold for ALL forced-search turns belongs in HERE, not at
 * the call sites — a field set at one of the six is a field missing from five,
 * and the header used to count three, so the omission reads as complete.
 */
export async function classifyWithForcedSearch(opts: {
  reason: string;
  docCount: number;
  userContent: string;
  conversationContext: string | null;
  topicalContext: string | null;
  temporal: { hasTemporal: boolean };
  complexity: 'simple' | 'moderate' | 'complex';
  startTime: number;
  gatherSources?: GatherSource[];
}): Promise<Partial<ChatGraphState>> {
  const {
    reason,
    docCount,
    userContent,
    conversationContext,
    topicalContext,
    temporal,
    complexity,
    startTime,
    gatherSources,
  } = opts;

  log.info(
    `[Classifier] ${reason} detected (${docCount} item(s)), refining the query with the LLM${topicalContext ? ' + topical context' : ''}`
  );

  // The intent is already decided (forced to `search` below); the only open
  // question is WHAT to search for. That used to go through CLASSIFIER_PROMPT —
  // 27.6k characters of tool taxonomy to produce a search string, whose intent
  // verdict was then discarded by the hardcoded `intent: 'search'`.
  //
  // Of the six fields the old call kept, two are load-bearing here and both
  // survive: `searchQuery` and `subQueries` come from the resolver,
  // `detectedFilters` from the deterministic heuristic the catch branch already
  // used — except the content type, which the resolver names when it sees one
  // (`forcedSearchFilters`). `documentSubtype` and `targetGroupName` are read only by document-
  // CREATION and share paths, which a forced-search turn never reaches.
  //
  // `documentSubtype` was briefly set here, so that a search turn could tell
  // respondNode which Textsorte it owed. It is gone again because the noun it
  // detects answers "did the user SAY this word", not "did the user ORDER it" —
  // and on these six paths the retrieval phrasing is the common one: "was steht
  // in der Pressemitteilung", "fasse den Antrag zusammen". A note built on that
  // tells the model to WRITE the thing it was asked to FIND. The ordered form
  // now hangs on the recipe instead (`getOrderedTextFormNote` in respondNode),
  // which carries its own negation/meta/transformation guards.
  //
  // `secondaryIntent` is the one real behaviour change: it is now always null
  // here, so these turns stop being kicked out of the agentic loop by
  // `decideRunAgentic`'s secondary kill-switch. A document/notebook turn now
  // reaches the loop, where the model can actually call the retrieval tools.
  const refined = await refineSearchQuery({ userContent, conversationContext, topicalContext });
  const optimizedQuery = refined?.query || extractSearchTopic(userContent) || userContent;

  log.info(
    `[Classifier] ${reason}: query "${userContent.slice(0, 50)}" → "${optimizedQuery}"${
      refined ? '' : ' (heuristic fallback)'
    }`
  );

  return {
    intent: 'search',
    searchSources: [],
    searchQuery: optimizedQuery,
    subQueries: refined?.subQueries ?? null,
    detectedFilters: forcedSearchFilters(userContent, refined?.contentType ?? null),
    reasoning: refined
      ? `${reason} forces search intent; query refined`
      : `${reason} forces search intent (refine unavailable, heuristic fallback)`,
    hasTemporal: temporal.hasTemporal,
    complexity,
    classificationTimeMs: Date.now() - startTime,
    ...(gatherSources ? { gatherSources } : {}),
  };
}

/**
 * Material the person picked (@dokumentchat, @document, Wolke, Connect, a
 * notebook source from the reader) is not an intent. The unified loop reads it
 * itself (`resolveTurnMaterial`: up-front seed plus reader tools) and the model
 * decides what the turn wants, with every tool the turn would have without the
 * pick. Until 06.11.2026 these picks forced `search`, which mounts no creation
 * tool. The refined query stays: it is what the up-front seed searches with.
 * With the loop off, `agentic` has no single pass, so the pick keeps `search`.
 */
export async function classifyPickedMaterial(
  opts: Parameters<typeof classifyWithForcedSearch>[0] & {
    /** False for a pick of photos only: there is no text to read up front. */
    hasText?: boolean;
  }
): Promise<Partial<ChatGraphState>> {
  const { hasText = true, ...forced } = opts;
  const routed = await classifyWithForcedSearch(forced);
  if (!isAgenticLoopEnabled()) return routed;
  return {
    ...routed,
    intent: 'agentic',
    readsPickedMaterial: hasText,
    reasoning: `${opts.reason}: picked material → loop (${routed.reasoning ?? ''})`,
  };
}
