/**
 * Reel render worker. Takes benchmark jobs from `reel-render:queue` one at a
 * time, renders the bundled test composition and writes progress back to the
 * job key the API reads. Keeps `reel-render:heartbeat` alive so the admin page
 * can tell whether a worker is there.
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createClient } from 'redis';

import { readHardware } from './hardware.js';
import { isRunnable, keepLock, releaseLock } from './lock.js';
import { failOrphanedJob } from './orphan.js';
import { runJob } from './runJob.js';
import { type BenchmarkJob, JOB_TTL_S, KEYS } from './types.js';

const HEARTBEAT_TTL_S = 60;
const HEARTBEAT_EVERY_MS = 20_000;

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const fixtureDir = process.env.REEL_RENDER_FIXTURE_DIR ?? join(root, 'fixture');
// Resolved like an import, so it works in the hoisted dev tree and in the
// image's isolated one; run with this node, no exec bit needed.
const require = createRequire(import.meta.url);
const cliPath =
  process.env.REEL_RENDER_CLI ??
  join(dirname(require.resolve('hyperframes/package.json')), 'bin', 'hyperframes.mjs');

const redisUrl = process.env.REDIS_URL;
if (!redisUrl) throw new Error('REDIS_URL is not set');

const redis = createClient({ url: redisUrl });
// BLPOP holds its connection; the heartbeat and job writes need their own.
const queue = redis.duplicate();
redis.on('error', (err) => console.error('[reel-render] redis error', err));
queue.on('error', (err) => console.error('[reel-render] redis (queue) error', err));

async function loadJob(id: string): Promise<BenchmarkJob | null> {
  const raw = await redis.get(KEYS.job(id));
  return raw ? (JSON.parse(raw) as BenchmarkJob) : null;
}

async function saveJob(job: BenchmarkJob): Promise<void> {
  await redis.set(KEYS.job(job.id), JSON.stringify(job), { EX: JOB_TTL_S });
}

let stopping = false;
let currentJobId: string | null = null;

async function loop(): Promise<void> {
  while (!stopping) {
    const next = await queue.blPop(KEYS.queue, 5);
    if (!next) continue;
    const job = await loadJob(next.element);
    try {
      if (!job || !isRunnable(job)) continue;
      currentJobId = job.id;
      await keepLock(redis, job.id);
      console.info(`[reel-render] job ${job.id}: ${job.durationSeconds}s, workers ${job.workers}`);
      const done = await runJob(job, {
        spawn: (cmd, args, opts) => spawn(process.execPath, [cmd, ...args], { env: opts.env }),
        save: saveJob,
        readHardware,
        cliPath,
        fixtureDir,
      });
      await saveJob(done);
      console.info(`[reel-render] job ${job.id}: ${done.status} in ${done.totalSeconds}s`);
    } catch (error) {
      console.error(`[reel-render] job ${next.element} crashed`, error);
      if (job) {
        await saveJob({
          ...job,
          status: 'failed',
          error: error instanceof Error ? error.message : String(error),
          finishedAt: new Date().toISOString(),
        });
      }
    } finally {
      currentJobId = null;
      if (job && isRunnable(job)) await releaseLock(redis, job.id);
    }
  }
}

async function main(): Promise<void> {
  await Promise.all([redis.connect(), queue.connect()]);
  const orphan = await failOrphanedJob(redis);
  if (orphan) console.warn(`[reel-render] marked orphaned job ${orphan} as failed`);
  const beat = async () => {
    await redis.set(KEYS.heartbeat, '1', { EX: HEARTBEAT_TTL_S });
    if (currentJobId) await keepLock(redis, currentJobId);
  };
  await beat();
  const timer = setInterval(() => {
    beat().catch((err: unknown) => console.error('[reel-render] heartbeat failed', err));
  }, HEARTBEAT_EVERY_MS);

  // Finish the running render, then exit.
  process.on('SIGTERM', () => {
    stopping = true;
  });
  console.info('[reel-render] waiting for jobs');
  await loop();
  clearInterval(timer);
  await redis.del(KEYS.heartbeat);
  await Promise.all([redis.quit(), queue.quit()]);
}

main().catch((error: unknown) => {
  console.error('[reel-render] fatal', error);
  process.exit(1);
});
