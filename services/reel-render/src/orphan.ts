/**
 * A job left `running` by a crashed worker would otherwise hold
 * `reel-render:active` until its 30-minute TTL runs out. On start the worker
 * fails it and releases the lock; a `queued` job is still in the queue and
 * keeps its lock.
 */
import { type BenchmarkJob, JOB_TTL_S, KEYS } from './types.js';

export interface OrphanRedis {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, opts?: { EX?: number }): Promise<string | null>;
  del(key: string): Promise<number>;
}

/** Returns the id of the job it failed, or null. */
export async function failOrphanedJob(redis: OrphanRedis): Promise<string | null> {
  const activeId = await redis.get(KEYS.active);
  if (!activeId) return null;
  const raw = await redis.get(KEYS.job(activeId));
  const job = raw ? (JSON.parse(raw) as BenchmarkJob) : null;
  if (job?.status !== 'running') return null;
  const failed: BenchmarkJob = {
    ...job,
    status: 'failed',
    error: 'Worker abgebrochen.',
    finishedAt: new Date().toISOString(),
  };
  await redis.set(KEYS.job(activeId), JSON.stringify(failed), { EX: JOB_TTL_S });
  await redis.del(KEYS.active);
  return activeId;
}
