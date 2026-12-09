import { type StartSuggestionsResponse, startSuggestionKindSchema } from '@gruenerator/contracts';
import { z } from 'zod';

import { createLogger } from '../../utils/logger.js';
import redisClient from '../../utils/redis/client.js';
import { deleteCachedKey, getCachedJson, setCachedJson } from '../../utils/redis/jsonCache.js';
import { runWithUsageContext } from '../../utils/usageContext.js';

import { starterSet } from './fallback.js';
import { generateSuggestions } from './generate.js';
import { isPersonalizable, loadSuggestionSources, sourceFingerprint } from './sources.js';

import type { CachedSuggestion, SuggestionSources } from './types.js';

const log = createLogger('startSuggestions');

const CACHE_TTL_SECONDS = 7 * 24 * 3600;
const LOCK_TTL_SECONDS = 60;
const REFRESH_MIN_AGE_MS = 30 * 60 * 1000;
const MIN_SHOWN = 3;

const cacheKey = (userId: string) => `start-suggestions:v2:${userId}`;
const lockKey = (userId: string) => `start-suggestions:lock:${userId}`;

const cacheSchema = z.object({
  generatedAt: z.string(),
  fingerprint: z.string(),
  items: z.array(
    z.object({
      text: z.string(),
      kind: startSuggestionKindSchema,
      sources: z.array(z.object({ kind: z.enum(['chat', 'document', 'memory']), id: z.string() })),
    })
  ),
});
type CacheEntry = z.infer<typeof cacheSchema>;

type Refresh = 'none' | 'started' | 'running';

/**
 * Only suggestions whose every source is still live. That one check covers
 * trashed or deleted chats and documents, deleted memories, memory switched
 * off, and sources that fell out of the 30-day window.
 */
function liveSuggestions(entry: CacheEntry | null, s: SuggestionSources): CachedSuggestion[] {
  if (!entry) return [];
  const live = new Set(s.items.map((i) => `${i.kind}:${i.id}`));
  return entry.items.filter((x) => x.sources.every((src) => live.has(`${src.kind}:${src.id}`)));
}

function needsRefresh(entry: CacheEntry | null, s: SuggestionSources, shown: number): boolean {
  if (!entry) return true;
  if (entry.fingerprint === sourceFingerprint(s)) return false;
  // Too few left after the live filter: don't sit on the starter set for half an hour.
  if (shown < MIN_SHOWN) return true;
  return Date.now() - Date.parse(entry.generatedAt) >= REFRESH_MIN_AGE_MS;
}

async function generateAndStore(s: SuggestionSources): Promise<void> {
  const fingerprint = sourceFingerprint(s);
  const items = await generateSuggestions(s);
  if (!items) return;
  const entry: CacheEntry = { generatedAt: new Date().toISOString(), fingerprint, items };
  await setCachedJson(cacheKey(s.userId), entry, CACHE_TTL_SECONDS);
}

/** Starts a generation in the background unless one is fresh or already running. Never awaits the model. */
async function refreshIfNeeded(
  entry: CacheEntry | null,
  s: SuggestionSources,
  shown: number
): Promise<Refresh> {
  if (!needsRefresh(entry, s, shown)) return 'none';
  let acquired: boolean;
  try {
    acquired =
      (await redisClient.set(lockKey(s.userId), '1', { NX: true, EX: LOCK_TTL_SECONDS })) === 'OK';
  } catch (error) {
    log.warn(`lock unavailable user=${s.userId}: ${(error as Error).message}`);
    return 'none';
  }
  if (!acquired) return 'running';
  void runWithUsageContext({ req: { user: { id: s.userId } }, feature: 'chat' }, () =>
    generateAndStore(s).catch((error: unknown) =>
      log.warn(`generation failed user=${s.userId}: ${(error as Error).message}`)
    )
  );
  return 'started';
}

/** Reads the cache for loaded sources; `'fallback'` = nothing personal to show or refresh. */
async function prepare(
  userId: string,
  s: SuggestionSources | null
): Promise<
  { s: SuggestionSources; entry: CacheEntry | null; shown: CachedSuggestion[] } | 'fallback'
> {
  if (!s) return 'fallback';
  if (!s.hasConsent) {
    await deleteCachedKey(cacheKey(userId));
    return 'fallback';
  }
  if (!isPersonalizable(s)) return 'fallback';
  const entry = await getCachedJson(cacheKey(userId), cacheSchema);
  return { s, entry, shown: liveSuggestions(entry, s) };
}

export async function getStartSuggestions(userId: string): Promise<StartSuggestionsResponse> {
  const s = await loadSuggestionSources(userId);
  const locale = s?.locale ?? 'de-DE';
  const prepared = await prepare(userId, s);
  if (prepared === 'fallback') return { status: 'fallback', suggestions: starterSet(locale) };
  const { entry, shown } = prepared;
  const refresh = await refreshIfNeeded(entry, prepared.s, shown.length);
  const pending = refresh !== 'none';
  if (shown.length >= MIN_SHOWN) {
    return {
      status: pending ? 'generating' : 'ready',
      suggestions: shown.slice(0, 5).map(({ text, kind }) => ({ text, kind })),
    };
  }
  return { status: pending ? 'generating' : 'fallback', suggestions: starterSet(locale) };
}

/** Consent withdrawn or account deleted: the texts derive from the person's chats. */
export async function forgetStartSuggestions(userId: string): Promise<void> {
  await deleteCachedKey(cacheKey(userId));
}

/** Login trigger: same lock and freshness rule as the read, no answer. Never throws. */
export async function warmStartSuggestions(userId: string): Promise<void> {
  try {
    const prepared = await prepare(userId, await loadSuggestionSources(userId));
    if (prepared === 'fallback') return;
    await refreshIfNeeded(prepared.entry, prepared.s, prepared.shown.length);
  } catch (error) {
    log.warn(`warm failed user=${userId}: ${(error as Error).message}`);
  }
}
