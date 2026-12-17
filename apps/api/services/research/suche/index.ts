/**
 * `/suche` — the search page's pipeline, run step by step by
 * `routes/search/searchGraphContractRouter.ts` so it can stream between steps:
 *
 *   planQuery → searchSources | deepResearch → (rerank, quality gate)
 *   → answerPrompt → (stream) → suggestFollowUps
 */

export { initializeSucheState } from './state.js';
export type { SucheState, SucheInput, SearchMode, ChatSearchResult } from './types.js';

export { planQuery } from './steps/planQuery.js';
export { searchSources } from './steps/searchSources.js';
export { deepResearch, type ResearchProgress } from './steps/deepResearch.js';
export { answerPrompt } from './steps/answerPrompt.js';
export { suggestFollowUps } from './steps/followUps.js';
