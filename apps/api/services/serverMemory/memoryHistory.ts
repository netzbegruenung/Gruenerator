/**
 * Memory history of the API workers: a Redis stream that every worker appends
 * to, and the read side for the admin page. Numbers and sync names only, no
 * user data. Docker logs would be gone after every deploy, and the growth in
 * question takes days (#6956).
 */
import { toError } from '../../utils/errors/index.js';
import { createLogger } from '../../utils/logger.js';
import { redisClient } from '../../utils/redis/index.js';

import type {
  ServerMemoryPoint,
  ServerMemoryRange,
  ServerMemoryResponse,
} from '@gruenerator/contracts';

const log = createLogger('memoryHistory');

const STREAM_KEY = 'server-memory:history';
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const RETENTION_MS = 14 * DAY;
/** Without a report for this long a process counts as gone. */
const GONE_AFTER_MS = 3 * MINUTE;

const RANGES: Record<ServerMemoryRange, { days: number; stepMinutes: number }> = {
  '24h': { days: 1, stepMinutes: 5 },
  '7d': { days: 7, stepMinutes: 30 },
  '14d': { days: 14, stepMinutes: 60 },
};

export interface MemoryEntry {
  kind: 'sample' | 'sync-start' | 'sync-end';
  /** `host:pid` */
  process: string;
  rssMb: number;
  heapAfterGcMb: number | null;
  /** Only on sync entries. */
  sync: string | null;
}

/** Never throws: a missing point must not disturb a worker or a sync. */
export async function appendMemoryEntry(entry: MemoryEntry): Promise<void> {
  // Offline, the client would queue the command in memory until Redis is back.
  if (!redisClient.isReady) return;
  try {
    await redisClient.xAdd(
      STREAM_KEY,
      '*',
      {
        kind: entry.kind,
        process: entry.process,
        rss: String(entry.rssMb),
        ...(entry.heapAfterGcMb === null ? {} : { gc: String(entry.heapAfterGcMb) }),
        ...(entry.sync === null ? {} : { sync: entry.sync }),
      },
      {
        TRIM: {
          strategy: 'MINID',
          strategyModifier: '~',
          threshold: Date.now() - RETENTION_MS,
        },
      }
    );
  } catch (error) {
    log.warn(`Memory entry not stored: ${toError(error).message}`);
  }
}

export async function readMemoryHistory(
  range: ServerMemoryRange,
  now = Date.now()
): Promise<ServerMemoryResponse> {
  const from = now - RANGES[range].days * DAY;
  const messages = await redisClient.xRange(STREAM_KEY, String(from), String(now));
  const entries = (messages ?? []).map(({ id, message }) => ({
    at: Number(id.split('-')[0]),
    kind: message.kind as MemoryEntry['kind'],
    process: message.process ?? '',
    rssMb: Number(message.rss),
    heapAfterGcMb: message.gc === undefined ? null : Number(message.gc),
    sync: message.sync ?? null,
  }));
  return buildMemoryHistory(entries, from, now, RANGES[range].stepMinutes);
}

type TimedEntry = MemoryEntry & { at: number };

/** `entries` in time order, as the stream returns them. */
export function buildMemoryHistory(
  entries: TimedEntry[],
  from: number,
  to: number,
  stepMinutes: number
): ServerMemoryResponse {
  const step = stepMinutes * MINUTE;
  const start = Math.floor(from / step) * step;
  const stepOf = (at: number) => Math.floor((at - start) / step);

  const byProcess = new Map<string, TimedEntry[]>();
  for (const entry of entries) {
    const list = byProcess.get(entry.process);
    if (list) list.push(entry);
    else byProcess.set(entry.process, [entry]);
  }

  const slots: {
    lastAt: number;
    lastRssMb: number;
    points: ServerMemoryPoint[];
    restarts: number[];
  }[] = [];

  // Map order is the order of first reports, so a new process finds the slot
  // of the one that ended before it.
  for (const list of byProcess.values()) {
    const first = list[0]!;
    const last = list.at(-1)!;
    let slot = slots.find((s) => s.lastAt < first.at);
    if (!slot) {
      slot = {
        lastAt: 0,
        lastRssMb: 0,
        restarts: [],
        points: Array.from({ length: stepOf(to) + 1 }, (_, i) => ({
          t: start + i * step,
          rssMb: null,
          heapAfterGcMb: null,
          syncs: [],
        })),
      };
      slots.push(slot);
    }
    slot.lastAt = last.at;
    slot.lastRssMb = last.rssMb;
    // Reports come every minute, so a later first one means a fresh process.
    if (first.at - from > GONE_AFTER_MS) slot.restarts.push(first.at);

    for (const entry of list) {
      const point = slot.points[stepOf(entry.at)]!;
      point.rssMb = Math.max(point.rssMb ?? 0, entry.rssMb);
      point.heapAfterGcMb = entry.heapAfterGcMb ?? point.heapAfterGcMb;
    }

    const markSync = (sync: string, begin: number, end: number) => {
      for (let i = stepOf(begin); i <= stepOf(end); i++) {
        const { syncs } = slot.points[i]!;
        if (!syncs.includes(sync)) syncs.push(sync);
      }
    };
    const running = new Map<string, number>();
    for (const { kind, sync, at } of list) {
      if (sync === null) continue;
      if (kind === 'sync-start') running.set(sync, at);
      if (kind === 'sync-end') {
        // Without a start it began before the window, never before the process.
        markSync(sync, running.get(sync) ?? first.at, at);
        running.delete(sync);
      }
    }
    // Still running, or the process died in the middle of it.
    for (const [sync, begin] of running) markSync(sync, begin, last.at);
  }

  return {
    from,
    to,
    stepMinutes,
    workers: slots.map(({ points, restarts, lastAt, lastRssMb }, i) => ({
      slot: i + 1,
      points,
      restarts,
      currentRssMb: to - lastAt <= GONE_AFTER_MS ? lastRssMb : null,
    })),
  };
}
