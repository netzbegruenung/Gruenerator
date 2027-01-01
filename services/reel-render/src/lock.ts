/**
 * The API takes `reel-render:active` for 30 minutes when it queues a job, so a
 * job still waits if the worker is briefly away. Once the worker runs it, the
 * lock lives only as long as the worker keeps renewing it: a render longer than
 * 30 minutes keeps its lock, and a worker that died is reported within two
 * minutes instead of half an hour.
 */
import { type BenchmarkJob, KEYS } from './types.js';

export const LOCK_TTL_S = 120;

export interface LockRedis {
  get(key: string): Promise<string | null>;
  expire(key: string, seconds: number): Promise<number | boolean>;
  del(key: string): Promise<number>;
}

/** Renews the lock if it still belongs to `jobId`. */
export async function keepLock(redis: LockRedis, jobId: string): Promise<void> {
  if ((await redis.get(KEYS.active)) === jobId) await redis.expire(KEYS.active, LOCK_TTL_S);
}

/** Releases the lock only if it is `jobId`'s: a newer job may hold it already. */
export async function releaseLock(redis: LockRedis, jobId: string): Promise<void> {
  if ((await redis.get(KEYS.active)) === jobId) await redis.del(KEYS.active);
}

/** A queue entry whose job the API already gave up on is not rendered. */
export function isRunnable(job: Pick<BenchmarkJob, 'status'> | null): boolean {
  return job?.status === 'queued';
}
