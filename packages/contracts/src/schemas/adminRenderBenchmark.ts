/**
 * Render-Benchmark für animierte Reels (HyperFrames). Die API legt Jobs in
 * Redis ab, der Dienst `services/reel-render` rendert eine feste
 * Test-Komposition und schreibt Fortschritt und Phasen zurück.
 * Spiegelt apps/api/routes/admin/adminRenderBenchmarkContractRouter.ts.
 */
import { z } from 'zod';

export const renderBenchmarkStatusSchema = z.enum(['queued', 'running', 'completed', 'failed']);
export type RenderBenchmarkStatus = z.infer<typeof renderBenchmarkStatusSchema>;

/** Phasen, wie die HyperFrames-CLI sie in ihrer Zusammenfassung nennt. */
export const renderBenchmarkPhaseSchema = z.enum([
  'compile',
  'extract',
  'audio',
  'probe',
  'setup',
  'capture',
  'encode',
  'assemble',
]);
export type RenderBenchmarkPhase = z.infer<typeof renderBenchmarkPhaseSchema>;

export const renderBenchmarkWorkersSchema = z.union([
  z.literal('auto'),
  z.literal(1),
  z.literal(2),
  z.literal(4),
  z.literal(8),
]);
export type RenderBenchmarkWorkers = z.infer<typeof renderBenchmarkWorkersSchema>;

export const renderBenchmarkDurationSchema = z.union([z.literal(15), z.literal(60)]);
export type RenderBenchmarkDuration = z.infer<typeof renderBenchmarkDurationSchema>;

export const renderBenchmarkStartBodySchema = z.object({
  durationSeconds: renderBenchmarkDurationSchema,
  workers: renderBenchmarkWorkersSchema,
});
export type RenderBenchmarkStartBody = z.infer<typeof renderBenchmarkStartBodySchema>;

export const renderBenchmarkHardwareSchema = z.object({
  cpus: z.number().int(),
  memBytes: z.number(),
  cpuQuota: z.number().nullable(),
  memLimitBytes: z.number().nullable(),
  gpu: z.enum(['hardware', 'software', 'unknown']),
});
export type RenderBenchmarkHardware = z.infer<typeof renderBenchmarkHardwareSchema>;

export const renderBenchmarkPhaseTimingSchema = z.object({
  phase: renderBenchmarkPhaseSchema,
  seconds: z.number(),
});
export type RenderBenchmarkPhaseTiming = z.infer<typeof renderBenchmarkPhaseTimingSchema>;

export const renderBenchmarkJobSchema = z.object({
  id: z.string().uuid(),
  status: renderBenchmarkStatusSchema,
  durationSeconds: renderBenchmarkDurationSchema,
  workers: renderBenchmarkWorkersSchema,
  progressPct: z.number().min(0).max(100),
  phases: z.array(renderBenchmarkPhaseTimingSchema),
  totalSeconds: z.number().nullable(),
  hardware: renderBenchmarkHardwareSchema.nullable(),
  error: z.string().nullable(),
  createdAt: z.string(),
  startedAt: z.string().nullable(),
  finishedAt: z.string().nullable(),
});
export type RenderBenchmarkJob = z.infer<typeof renderBenchmarkJobSchema>;

export const renderBenchmarkListResponseSchema = z.object({
  workerAlive: z.boolean(),
  jobs: z.array(renderBenchmarkJobSchema),
});
export type RenderBenchmarkListResponse = z.infer<typeof renderBenchmarkListResponseSchema>;

export const renderBenchmarkStartResponseSchema = z.object({ id: z.string().uuid() });

export const renderBenchmarkErrorSchema = z.object({
  success: z.literal(false),
  message: z.string(),
});
