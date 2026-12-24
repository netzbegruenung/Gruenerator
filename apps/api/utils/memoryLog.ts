import { type PerformanceEntry, PerformanceObserver, constants } from 'node:perf_hooks';

import { createLogger } from './logger.js';

const log = createLogger('Memory');

const INTERVAL_MS = 60_000;

let timer: NodeJS.Timeout | null = null;
let heapAfterMajorGc: number | null = null;

const mb = (bytes: number): number => Math.round(bytes / 1024 / 1024);

/**
 * One line with the memory of this process, in MB.
 *
 * `heap` still contains garbage. `heapAfterGc`, read shortly after the last
 * full collection (gc entries arrive asynchronously), is close to what is
 * really in use, so that is the number to follow when looking for a leak. `native` is the rest of the RSS (libvips,
 * allocator leftovers), which no V8 heap limit covers.
 */
export function logMemory(label: string): void {
  const { rss, heapTotal, heapUsed, external, arrayBuffers } = process.memoryUsage();
  log.info(
    `${label} pid=${process.pid} rss=${mb(rss)} heap=${mb(heapUsed)}/${mb(heapTotal)}` +
      ` heapAfterGc=${heapAfterMajorGc === null ? '-' : mb(heapAfterMajorGc)}` +
      ` native=${mb(rss - heapTotal)} external=${mb(external)} buffers=${mb(arrayBuffers)}`
  );
}

/** Per cluster worker (#6956). */
export function startMemoryLog(): void {
  if (timer) return;
  new PerformanceObserver((list) => {
    // `detail` exists on gc entries, but @types/node leaves it off the base type.
    const entries = list.getEntries() as (PerformanceEntry & { detail?: { kind?: number } })[];
    const major = entries.some((e) => e.detail?.kind === constants.NODE_PERFORMANCE_GC_MAJOR);
    if (major) heapAfterMajorGc = process.memoryUsage().heapUsed;
  }).observe({ entryTypes: ['gc'] });
  timer = setInterval(() => logMemory('tick'), INTERVAL_MS);
  timer.unref();
}
