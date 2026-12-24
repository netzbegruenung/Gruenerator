/**
 * Memory history of the API workers, for the admin page „Speicher“ (#6956).
 * Mirrors apps/api/routes/admin/adminServerMemoryContractRouter.ts.
 * Not to be confused with `memory.ts`, which is what the chat remembers.
 */
import { z } from 'zod';

export const serverMemoryRangeSchema = z.enum(['24h', '7d', '14d']);
export type ServerMemoryRange = z.infer<typeof serverMemoryRangeSchema>;

export const serverMemoryQuerySchema = z.object({ range: serverMemoryRangeSchema });

export const serverMemoryPointSchema = z.object({
  /** Start of the time step, epoch ms. */
  t: z.number(),
  /** Highest value in the step; null when no worker reported (outage, before the first deploy). */
  rssMb: z.number().nullable(),
  /** Last value in the step; null until the first full collection of a process. */
  heapAfterGcMb: z.number().nullable(),
  /** Content syncs that ran in the step, e.g. `landesverbaende:TH`. */
  syncs: z.array(z.string()),
});
export type ServerMemoryPoint = z.infer<typeof serverMemoryPointSchema>;

export const serverMemoryWorkerSchema = z.object({
  /** 1-based. A restarted process takes over the slot of the one it replaces. */
  slot: z.number().int(),
  points: z.array(serverMemoryPointSchema),
  /** Epoch ms of the first report of every process that started in the window. */
  restarts: z.array(z.number()),
  /** Latest report, only while the process still reports. */
  currentRssMb: z.number().nullable(),
});
export type ServerMemoryWorker = z.infer<typeof serverMemoryWorkerSchema>;

export const serverMemoryResponseSchema = z.object({
  from: z.number(),
  to: z.number(),
  stepMinutes: z.number(),
  workers: z.array(serverMemoryWorkerSchema),
});
export type ServerMemoryResponse = z.infer<typeof serverMemoryResponseSchema>;

export const serverMemoryErrorSchema = z.object({
  success: z.literal(false),
  message: z.string(),
});
