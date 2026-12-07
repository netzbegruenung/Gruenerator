/**
 * Job shape the worker reads from and writes to Redis.
 *
 * Mirrors `renderBenchmarkJobSchema` in @gruenerator/contracts by hand, so the
 * image needs no workspace package at runtime. `runJob.vitest.ts` parses a
 * worker-built job with the real schema and fails when the two drift apart.
 */
export const PHASES = [
  'compile',
  'extract',
  'audio',
  'probe',
  'setup',
  'capture',
  'encode',
  'assemble',
] as const;
export type Phase = (typeof PHASES)[number];

export type Workers = 'auto' | 1 | 2 | 4 | 8;

export interface PhaseTiming {
  phase: Phase;
  seconds: number;
}

export interface Hardware {
  cpus: number;
  memBytes: number;
  cpuQuota: number | null;
  memLimitBytes: number | null;
  gpu: 'hardware' | 'software' | 'unknown';
}

export interface BenchmarkJob {
  id: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  durationSeconds: 15 | 60;
  workers: Workers;
  progressPct: number;
  phases: PhaseTiming[];
  totalSeconds: number | null;
  hardware: Hardware | null;
  error: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

/** Redis keys shared with apps/api/services/renderBenchmark/renderBenchmarkStore.ts (F0). */
export const KEYS = {
  queue: 'reel-render:queue',
  heartbeat: 'reel-render:heartbeat',
  active: 'reel-render:active',
  job: (id: string) => `reel-render:job:${id}`,
} as const;

export const JOB_TTL_S = 30 * 24 * 60 * 60;
