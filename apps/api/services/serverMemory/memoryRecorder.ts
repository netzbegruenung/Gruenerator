import { hostname } from 'node:os';
import { type PerformanceEntry, PerformanceObserver, constants } from 'node:perf_hooks';

import { createLogger } from '../../utils/logger.js';

import { appendMemoryEntry } from './memoryHistory.js';

const log = createLogger('Memory');

const INTERVAL_MS = 60_000;

/** A pid alone repeats across containers. */
const PROCESS_ID = `${hostname()}:${process.pid}`;

let timer: NodeJS.Timeout | null = null;
let heapAfterMajorGc: number | null = null;

const mb = (bytes: number): number => Math.round(bytes / 1024 / 1024);

const historyValues = () => ({
  process: PROCESS_ID,
  rssMb: mb(process.memoryUsage.rss()),
  heapAfterGcMb: heapAfterMajorGc === null ? null : mb(heapAfterMajorGc),
});

/**
 * Marks a content sync in the memory history and writes one log line, in MB.
 *
 * `heap` still contains garbage. `heapAfterGc`, read shortly after the last
 * full collection (gc entries arrive asynchronously), is close to what is
 * really in use, so that is the number to follow when looking for a leak.
 * `native` is the rest of the RSS (libvips, allocator leftovers), which no V8
 * heap limit covers.
 */
export function recordSyncMemory(phase: 'start' | 'end', sync: string): void {
  const { rss, heapTotal, heapUsed, external, arrayBuffers } = process.memoryUsage();
  log.info(
    `sync ${phase} ${sync} pid=${process.pid} rss=${mb(rss)} heap=${mb(heapUsed)}/${mb(heapTotal)}` +
      ` heapAfterGc=${heapAfterMajorGc === null ? '-' : mb(heapAfterMajorGc)}` +
      ` native=${mb(rss - heapTotal)} external=${mb(external)} buffers=${mb(arrayBuffers)}`
  );
  void appendMemoryEntry({ kind: `sync-${phase}`, sync, ...historyValues() });
}

/** One entry a minute per cluster worker, for the admin page „Speicher“ (#6956). */
export function startMemoryRecorder(): void {
  if (timer) return;
  new PerformanceObserver((list) => {
    // `detail` exists on gc entries, but @types/node leaves it off the base type.
    const entries = list.getEntries() as (PerformanceEntry & { detail?: { kind?: number } })[];
    const major = entries.some((e) => e.detail?.kind === constants.NODE_PERFORMANCE_GC_MAJOR);
    if (major) heapAfterMajorGc = process.memoryUsage().heapUsed;
  }).observe({ entryTypes: ['gc'] });
  timer = setInterval(
    () => void appendMemoryEntry({ kind: 'sample', sync: null, ...historyValues() }),
    INTERVAL_MS
  );
  timer.unref();
}
