import { describe, expect, it } from 'vitest';

import {
  renderBenchmarkJobSchema,
  renderBenchmarkStartBodySchema,
} from './adminRenderBenchmark.js';

const job = {
  id: '6b0f5c3e-1d2a-4b8e-9c1f-2a3b4c5d6e7f',
  status: 'completed',
  durationSeconds: 60,
  workers: 'auto',
  progressPct: 100,
  phases: [{ phase: 'capture', seconds: 483.9 }],
  totalSeconds: 584.4,
  hardware: { cpus: 2, memBytes: 4095631360, cpuQuota: null, memLimitBytes: null, gpu: 'software' },
  error: null,
  createdAt: '2026-12-07T11:00:00.000Z',
  startedAt: '2026-12-07T11:00:01.000Z',
  finishedAt: '2026-12-07T11:09:45.000Z',
};

describe('renderBenchmarkStartBodySchema', () => {
  it('accepts only 15 or 60 seconds', () => {
    expect(
      renderBenchmarkStartBodySchema.safeParse({ durationSeconds: 30, workers: 'auto' }).success
    ).toBe(false);
    expect(
      renderBenchmarkStartBodySchema.safeParse({ durationSeconds: 15, workers: 4 }).success
    ).toBe(true);
  });

  it('accepts only the listed worker counts', () => {
    expect(
      renderBenchmarkStartBodySchema.safeParse({ durationSeconds: 60, workers: 3 }).success
    ).toBe(false);
  });
});

describe('renderBenchmarkJobSchema', () => {
  it('parses a completed job', () => {
    expect(renderBenchmarkJobSchema.safeParse(job).success).toBe(true);
  });

  it('rejects an unknown phase', () => {
    const bad = { ...job, phases: [{ phase: 'warp', seconds: 1 }] };
    expect(renderBenchmarkJobSchema.safeParse(bad).success).toBe(false);
  });
});
