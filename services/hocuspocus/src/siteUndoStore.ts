/**
 * What it takes to take back an AI step on a site (`POST /internal/site/:id/undo`): per call of the
 * ops route under an `undoKey`, the doc state before and the change itself, as Yjs updates. Kept
 * in Redis, not in memory, because the doc is unloaded as soon as nobody is connected, and the
 * person may press „Zurücknehmen“ only later. `siteUndoUpdate` turns each pair into the update
 * that takes the change back.
 */
import { createLogger } from './logger.js';

const log = createLogger('SiteUndo');

/** How long a step can be taken back. */
const SITE_UNDO_TTL_SECONDS = 24 * 60 * 60;

export interface SiteUndoEntry {
  before: Uint8Array;
  change: Uint8Array;
}

export interface SiteUndoStore {
  push(siteId: string, undoKey: string, entry: SiteUndoEntry): Promise<void>;
  /** All entries of the key in the order they were pushed, removed in the same step. */
  take(siteId: string, undoKey: string): Promise<SiteUndoEntry[]>;
}

/** The commands of the node-redis client this store needs. */
export interface SiteUndoRedis {
  multi(): {
    rPush(key: string, value: string): unknown;
    expire(key: string, seconds: number): unknown;
    lRange(key: string, start: number, stop: number): unknown;
    del(key: string): unknown;
    exec(): Promise<unknown[]>;
  };
}

const keyOf = (siteId: string, undoKey: string) => `site-undo:${siteId}:${undoKey}`;

const encode = (entry: SiteUndoEntry) =>
  JSON.stringify({
    before: Buffer.from(entry.before).toString('base64'),
    change: Buffer.from(entry.change).toString('base64'),
  });

function decode(raw: unknown): SiteUndoEntry | null {
  try {
    const value = JSON.parse(String(raw)) as { before?: unknown; change?: unknown };
    if (typeof value.before !== 'string' || typeof value.change !== 'string') return null;
    return {
      before: new Uint8Array(Buffer.from(value.before, 'base64')),
      change: new Uint8Array(Buffer.from(value.change, 'base64')),
    };
  } catch {
    log.warn('Unreadable site undo entry skipped');
    return null;
  }
}

export function createRedisSiteUndoStore(redis: SiteUndoRedis): SiteUndoStore {
  return {
    async push(siteId, undoKey, entry) {
      const key = keyOf(siteId, undoKey);
      const tx = redis.multi();
      tx.rPush(key, encode(entry));
      tx.expire(key, SITE_UNDO_TTL_SECONDS);
      await tx.exec();
    },
    async take(siteId, undoKey) {
      const key = keyOf(siteId, undoKey);
      const tx = redis.multi();
      tx.lRange(key, 0, -1);
      tx.del(key);
      const [raw] = await tx.exec();
      return (Array.isArray(raw) ? raw : [])
        .map(decode)
        .filter((entry): entry is SiteUndoEntry => entry !== null);
    },
  };
}

/** For tests and setups without Redis. */
export function createMemorySiteUndoStore(): SiteUndoStore {
  const entries = new Map<string, SiteUndoEntry[]>();
  return {
    push: async (siteId, undoKey, entry) => {
      const key = keyOf(siteId, undoKey);
      entries.set(key, [...(entries.get(key) ?? []), entry]);
    },
    take: async (siteId, undoKey) => {
      const key = keyOf(siteId, undoKey);
      const list = entries.get(key) ?? [];
      entries.delete(key);
      return list;
    },
  };
}
