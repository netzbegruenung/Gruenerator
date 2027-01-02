/**
 * Per-user consumption tracking (tokens, requests, non-LLM operations).
 *
 * The request path must not pay for this: `recordTokenUsage` / `recordOperation`
 * only mutate an in-memory Map — no await, no database roundtrip. A timer
 * flushes accumulated deltas as one batched upsert every FLUSH_INTERVAL_MS (or
 * earlier once the buffer grows past FLUSH_THRESHOLD). Increments are additive
 * (`requests = requests + EXCLUDED.requests`), so every cluster worker can flush
 * its own buffer and Postgres sums them.
 *
 * Worst case a hard crash drops up to one flush interval of counters. That is
 * an acceptable trade for a consumption display. A flush that fails is not a
 * crash: its batch goes back into the buffer and the timer writes it again.
 */

import { sql } from 'drizzle-orm';

import { userUsageDaily } from '../../database/schema/index.js';
import { getDrizzleInstance } from '../../database/services/DrizzleService.js';
import { createLogger } from '../../utils/logger.js';
import { getUsageFeature, getUsageUserId } from '../../utils/usageContext.js';

import type { UsageUnit as ContractUsageUnit } from '@gruenerator/contracts';

const log = createLogger('usageTracking');

const FLUSH_INTERVAL_MS = 15_000;
const FLUSH_THRESHOLD = 200;
/**
 * Failed flushes in a row before the buffered batch is dropped (one minute at
 * the timer's pace). A row Postgres rejects would otherwise fail every later
 * flush and take all counters after it down with it.
 */
const MAX_FAILED_FLUSHES = 4;

/**
 * What is being counted — decides how the usage tab renders a row.
 *
 * Derived from the contract rather than restated, so the wire enum and the
 * server cannot drift apart. Note that for `speech_seconds` alone, `ops` carries
 * a DURATION in whole seconds rather than a count of operations.
 */
export type UsageUnit = ContractUsageUnit;

interface UsageDelta {
  userId: string;
  day: string;
  feature: string;
  provider: string;
  model: string;
  unit: UsageUnit;
  requests: number;
  inputTokens: number;
  outputTokens: number;
  /** Share of `inputTokens` the provider served from its prompt cache. */
  cachedInputTokens: number;
  ops: number;
  /** Measured footprint reported by GreenPT and Melious. */
  energyWms: number;
  emissionsUg: number;
  /** The calls the measured footprint covers — see `unmeasuredRemainder` in energyFootprint.ts. */
  measuredRequests: number;
  measuredInputTokens: number;
  measuredOutputTokens: number;
}

const buffer = new Map<string, UsageDelta>();
let flushTimer: NodeJS.Timeout | null = null;
let flushing: Promise<void> | null = null;
let failedFlushes = 0;

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Sum an entry into the buffer under its own day — a re-queued row keeps the day it was counted on. */
function merge(entry: UsageDelta): void {
  const key = `${entry.userId}|${entry.day}|${entry.feature}|${entry.provider}|${entry.model}|${entry.unit}`;
  const existing = buffer.get(key);
  if (existing) {
    existing.requests += entry.requests;
    existing.inputTokens += entry.inputTokens;
    existing.outputTokens += entry.outputTokens;
    existing.cachedInputTokens += entry.cachedInputTokens;
    existing.ops += entry.ops;
    existing.energyWms += entry.energyWms;
    existing.emissionsUg += entry.emissionsUg;
    existing.measuredRequests += entry.measuredRequests;
    existing.measuredInputTokens += entry.measuredInputTokens;
    existing.measuredOutputTokens += entry.measuredOutputTokens;
  } else {
    buffer.set(key, { ...entry });
  }
}

function add(entry: Omit<UsageDelta, 'day'>): void {
  merge({ ...entry, day: today() });

  ensureTimer();
  // While flushes fail the buffer stays over the threshold; the retry is the
  // timer's, not one write per recorded call.
  if (buffer.size >= FLUSH_THRESHOLD && failedFlushes === 0) void flushUsageBuffer();
}

function ensureTimer(): void {
  if (flushTimer) return;
  flushTimer = setInterval(() => {
    void flushUsageBuffer();
  }, FLUSH_INTERVAL_MS);
  // Never keep the process alive just to flush counters.
  flushTimer.unref?.();
}

/**
 * Record one completed LLM call. Silently ignored outside an authenticated
 * request context — background jobs (cron, scrapers) belong to no user.
 */
export function recordTokenUsage(params: {
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens?: number;
  userId?: string | null;
  feature?: string | null;
}): void {
  const userId = params.userId ?? getUsageUserId();
  if (!userId) return;

  add({
    userId,
    feature: params.feature ?? getUsageFeature() ?? 'other',
    provider: params.provider || 'unknown',
    model: params.model || 'unknown',
    unit: 'tokens',
    requests: 1,
    inputTokens: Math.max(0, Math.round(params.inputTokens || 0)),
    outputTokens: Math.max(0, Math.round(params.outputTokens || 0)),
    cachedInputTokens: Math.max(0, Math.round(params.cachedInputTokens || 0)),
    ops: 0,
    energyWms: 0,
    emissionsUg: 0,
    measuredRequests: 0,
    measuredInputTokens: 0,
    measuredOutputTokens: 0,
  });
}

/**
 * Record the MEASURED footprint of one call, for the providers that report it.
 *
 * Deliberately a second write rather than a field on `recordTokenUsage`: the
 * figures arrive from the HTTP layer (see services/ai/greenptImpact.ts), and on
 * a streamed response they arrive after the token counts have already been
 * booked. Both writes land on the same primary key, so Postgres sums them into
 * one row — `requests: 0` here keeps the request count from being doubled.
 *
 * The token counts are the measured call's own (from the response `usage`), so
 * the read path knows which part of the row the footprint covers: one feature
 * can mix measured and unmeasured calls of the same model in one row.
 */
export function recordImpact(params: {
  provider: string;
  model: string;
  energyWms: number;
  emissionsUg: number;
  inputTokens: number;
  outputTokens: number;
  userId?: string | null;
  feature?: string | null;
}): void {
  const userId = params.userId ?? getUsageUserId();
  if (!userId) return;

  add({
    userId,
    feature: params.feature ?? getUsageFeature() ?? 'other',
    provider: params.provider || 'unknown',
    model: params.model || 'unknown',
    unit: 'tokens',
    requests: 0,
    inputTokens: 0,
    outputTokens: 0,
    cachedInputTokens: 0,
    ops: 0,
    energyWms: Math.max(0, Math.round(params.energyWms || 0)),
    emissionsUg: Math.max(0, Math.round(params.emissionsUg || 0)),
    measuredRequests: 1,
    measuredInputTokens: Math.max(0, Math.round(params.inputTokens || 0)),
    measuredOutputTokens: Math.max(0, Math.round(params.outputTokens || 0)),
  });
}

/**
 * Record one non-LLM operation (generated image, transcription, web research).
 */
export function recordOperation(params: {
  unit: Exclude<UsageUnit, 'tokens'>;
  provider: string;
  model?: string | null;
  count?: number;
  userId?: string | null;
  feature?: string | null;
}): void {
  const userId = params.userId ?? getUsageUserId();
  if (!userId) return;

  add({
    userId,
    feature: params.feature ?? getUsageFeature() ?? 'other',
    provider: params.provider || 'unknown',
    model: params.model || params.provider || 'unknown',
    unit: params.unit,
    requests: 0,
    inputTokens: 0,
    outputTokens: 0,
    cachedInputTokens: 0,
    ops: params.count ?? 1,
    energyWms: 0,
    emissionsUg: 0,
    measuredRequests: 0,
    measuredInputTokens: 0,
    measuredOutputTokens: 0,
  });
}

/** Write everything buffered so far. Never throws. */
export async function flushUsageBuffer(): Promise<void> {
  if (flushing) return flushing;
  if (buffer.size === 0) return;

  const batch = [...buffer.values()];
  buffer.clear();

  flushing = (async () => {
    try {
      const db = getDrizzleInstance();
      await db
        .insert(userUsageDaily)
        .values(batch)
        .onConflictDoUpdate({
          target: [
            userUsageDaily.userId,
            userUsageDaily.day,
            userUsageDaily.feature,
            userUsageDaily.provider,
            userUsageDaily.model,
            userUsageDaily.unit,
          ],
          set: {
            requests: sql`${userUsageDaily.requests} + excluded.requests`,
            inputTokens: sql`${userUsageDaily.inputTokens} + excluded.input_tokens`,
            outputTokens: sql`${userUsageDaily.outputTokens} + excluded.output_tokens`,
            cachedInputTokens: sql`${userUsageDaily.cachedInputTokens} + excluded.cached_input_tokens`,
            ops: sql`${userUsageDaily.ops} + excluded.ops`,
            energyWms: sql`${userUsageDaily.energyWms} + excluded.energy_wms`,
            emissionsUg: sql`${userUsageDaily.emissionsUg} + excluded.emissions_ug`,
            measuredRequests: sql`${userUsageDaily.measuredRequests} + excluded.measured_requests`,
            measuredInputTokens: sql`${userUsageDaily.measuredInputTokens} + excluded.measured_input_tokens`,
            measuredOutputTokens: sql`${userUsageDaily.measuredOutputTokens} + excluded.measured_output_tokens`,
            updatedAt: new Date(),
          },
        });
      failedFlushes = 0;
    } catch (error) {
      failedFlushes += 1;
      if (failedFlushes >= MAX_FAILED_FLUSHES) {
        failedFlushes = 0;
        log.error(
          `[UsageTracking] Flush failed ${MAX_FAILED_FLUSHES} times in a row, dropping ${batch.length} entries:`,
          error
        );
      } else {
        for (const entry of batch) merge(entry);
        log.warn(`[UsageTracking] Flush of ${batch.length} entries failed, retrying:`, error);
      }
    } finally {
      flushing = null;
    }
  })();

  return flushing;
}

/** Stop the flush timer and drain the buffer once — for graceful shutdown. */
export async function stopUsageTracking(): Promise<void> {
  if (flushTimer) {
    clearInterval(flushTimer);
    flushTimer = null;
  }
  // A running flush took its batch already; what was counted since needs one of its own.
  await flushing;
  await flushUsageBuffer();
}

process.on('SIGTERM', () => void stopUsageTracking());
process.on('SIGINT', () => void stopUsageTracking());
