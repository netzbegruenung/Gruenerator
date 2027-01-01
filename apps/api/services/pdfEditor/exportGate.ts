/**
 * The export runs synchronously in the API request and a redacted page is rasterized, so it is
 * CPU- and memory-heavy. At most MAX_CONCURRENT_EXPORTS run per process; there is no queue —
 * an over-limit caller learns 'busy' at once and retries.
 */
export const MAX_CONCURRENT_EXPORTS = 2;

let running = 0;

export async function withExportSlot<T>(fn: () => Promise<T>): Promise<T | 'busy'> {
  if (running >= MAX_CONCURRENT_EXPORTS) return 'busy';
  running++;
  try {
    return await fn();
  } finally {
    running--;
  }
}
