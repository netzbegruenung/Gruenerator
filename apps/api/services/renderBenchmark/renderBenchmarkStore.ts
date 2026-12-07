/**
 * Redis-Seite des Render-Benchmarks. Die API legt hier Jobs ab, der Dienst
 * `services/reel-render` holt sie aus `reel-render:queue` und schreibt
 * Fortschritt und Phasen in denselben Job-Key zurück.
 *
 * Die Keys sind F0: der Worker liest und schreibt dieselben Namen.
 */
import crypto from 'crypto';

import {
  type RenderBenchmarkJob,
  type RenderBenchmarkListResponse,
  type RenderBenchmarkStartBody,
  renderBenchmarkJobSchema,
} from '@gruenerator/contracts';

const QUEUE_KEY = 'reel-render:queue';
const HISTORY_KEY = 'reel-render:history';
const HEARTBEAT_KEY = 'reel-render:heartbeat';
/** Hält die Id des laufenden Benchmarks; der Worker löscht sie nach dem Job. */
const ACTIVE_KEY = 'reel-render:active';
const jobKey = (id: string) => `reel-render:job:${id}`;

const JOB_TTL_S = 30 * 24 * 60 * 60;
const ACTIVE_TTL_S = 1800;
const HISTORY_LENGTH = 20;

/** Die Befehle, die der Store braucht — `redisClient` erfüllt sie, der Test reicht einen Ersatz. */
export interface BenchmarkRedis {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, opts?: { NX?: boolean; EX?: number }): Promise<string | null>;
  del(key: string): Promise<number>;
  exists(key: string): Promise<number>;
  lPush(key: string, value: string): Promise<number>;
  rPush(key: string, value: string): Promise<number>;
  lTrim(key: string, start: number, stop: number): Promise<string>;
  lRange(key: string, start: number, stop: number): Promise<string[]>;
}

export type StartResult =
  { ok: true; id: string } | { ok: false; status: 409 | 503; message: string };

export async function startBenchmark(
  redis: BenchmarkRedis,
  body: RenderBenchmarkStartBody
): Promise<StartResult> {
  if (!(await redis.exists(HEARTBEAT_KEY))) {
    return { ok: false, status: 503, message: 'Render-Worker nicht erreichbar.' };
  }
  const id = crypto.randomUUID();
  const claimed = await redis.set(ACTIVE_KEY, id, { NX: true, EX: ACTIVE_TTL_S });
  if (!claimed) {
    return { ok: false, status: 409, message: 'Es läuft bereits ein Benchmark.' };
  }
  const job: RenderBenchmarkJob = {
    id,
    status: 'queued',
    durationSeconds: body.durationSeconds,
    workers: body.workers,
    progressPct: 0,
    phases: [],
    totalSeconds: null,
    hardware: null,
    error: null,
    createdAt: new Date().toISOString(),
    startedAt: null,
    finishedAt: null,
  };
  await redis.set(jobKey(id), JSON.stringify(job), { EX: JOB_TTL_S });
  await redis.lPush(HISTORY_KEY, id);
  await redis.lTrim(HISTORY_KEY, 0, HISTORY_LENGTH - 1);
  await redis.rPush(QUEUE_KEY, id);
  return { ok: true, id };
}

export async function getBenchmark(
  redis: BenchmarkRedis,
  id: string
): Promise<RenderBenchmarkJob | null> {
  const raw = await redis.get(jobKey(id));
  if (!raw) return null;
  const parsed = renderBenchmarkJobSchema.safeParse(JSON.parse(raw));
  if (!parsed.success) return null;
  const job = parsed.data;
  if (job.status !== 'queued' && job.status !== 'running') return job;

  // Ohne Sperre auf diese Id läuft der Job nicht mehr: der Worker ist während
  // des Renders gestorben, oder die Sperre ist nach 30 min abgelaufen.
  if ((await redis.get(ACTIVE_KEY)) === id) return job;
  const aborted: RenderBenchmarkJob = {
    ...job,
    status: 'failed',
    error: 'Worker abgebrochen.',
    finishedAt: new Date().toISOString(),
  };
  await redis.set(jobKey(id), JSON.stringify(aborted), { EX: JOB_TTL_S });
  return aborted;
}

export async function listBenchmarks(redis: BenchmarkRedis): Promise<RenderBenchmarkListResponse> {
  const ids = await redis.lRange(HISTORY_KEY, 0, HISTORY_LENGTH - 1);
  const jobs = await Promise.all(ids.map((id) => getBenchmark(redis, id)));
  return {
    workerAlive: (await redis.exists(HEARTBEAT_KEY)) > 0,
    jobs: jobs.filter((job): job is RenderBenchmarkJob => job !== null),
  };
}
