/**
 * Zod schemas for the user's explicit memory ("Gedächtnis").
 *
 * Two kinds only, and the split is what the prompt does with them:
 * `anweisung` is a standing rule the assistant follows on every answer and is
 * therefore ALWAYS in the system prompt; `fakt` is a statement about the person
 * that is injected wholesale while there are few and retrieved semantically
 * once there are many. The DB column `user_memories.kind` is text and checks
 * against exactly these two values.
 */
import { z } from 'zod';

export const memoryKindSchema = z.enum(['anweisung', 'fakt']);
export type MemoryKind = z.infer<typeof memoryKindSchema>;

/** `chat` = the model saved it through the `memory` tool; `manual` = the person
 *  typed it into the settings tab.
 *
 *  Frozen at two values: the contracts client validates responses, so a third
 *  value here would break older desktop builds loading the list. The full
 *  origin travels in `origin`; `source` is its legacy projection. Remove
 *  `source` from the wire no earlier than 2027-06-01. */
export const memorySourceSchema = z.enum(['chat', 'manual']);
export type MemorySource = z.infer<typeof memorySourceSchema>;

/** Where a memory came from — the value of `user_memories.source`.
 *  `auto` = proposed by the automatic review, `import` = brought in from
 *  another assistant. */
export const memoryOriginSchema = z.enum(['chat', 'manual', 'auto', 'import']);
export type MemoryOrigin = z.infer<typeof memoryOriginSchema>;

/** Upper bound for one memory. Enforced by the DB check, the service and the
 *  tool schema alike — a memory is one sentence, not a document. */
export const MEMORY_TEXT_MAX_CHARS = 400;

/** What one person may hold: rows and characters across all rows. Every
 *  `anweisung` is in every prompt, so the character bound is what keeps the
 *  block small. The service enforces both; the import preview counts against
 *  them. */
export const MEMORY_MAX_ENTRIES = 60;
export const MEMORY_MAX_TOTAL_CHARS = 8_000;

/** The same caps for the person's entries of ONE project (Projekt-Gedächtnis).
 *  Counted per project, separately from the general ones above. */
export const MEMORY_PROJECT_MAX_ENTRIES = 30;
export const MEMORY_PROJECT_MAX_TOTAL_CHARS = 4_000;

/** Upper bound for text pasted into the import preview. */
export const MEMORY_IMPORT_TEXT_MAX_CHARS = 20_000;

export const userMemorySchema = z.object({
  id: z.string().guid(),
  kind: memoryKindSchema,
  text: z.string().min(1).max(MEMORY_TEXT_MAX_CHARS),
  /** Legacy projection of `origin` (`auto → chat`, `import → manual`). */
  source: memorySourceSchema,
  origin: memoryOriginSchema,
  /** Projekt-Gedächtnis: the project this entry applies in; null = everywhere.
   *  Optional on the wire so older builds' fixtures keep parsing. */
  groupId: z.string().guid().nullable().optional(),
  created_at: z.string(),
  updated_at: z.string(),
});
export type UserMemory = z.infer<typeof userMemorySchema>;

// ── „Von selbst merken" (automatic review) ───────────────────────────────────

/** What the automatic review did to one entry. */
export const memoryChangeActionSchema = z.enum(['added', 'replaced']);
export type MemoryChangeAction = z.infer<typeof memoryChangeActionSchema>;

/** One entry the automatic review wrote in a turn — the chip under the answer
 *  („Gemerkt: …" with „Vergessen"). Live as the SSE event `memory_changes`,
 *  after a reload from `memoryChanges` on the assistant message. */
export const memoryChangeSchema = z.object({
  id: z.string(),
  kind: memoryKindSchema,
  text: z.string(),
  action: memoryChangeActionSchema,
});
export type MemoryChange = z.infer<typeof memoryChangeSchema>;

export const memoryChangesSchema = z.array(memoryChangeSchema);

// ── HTTP shapes (memoryContract) ─────────────────────────────────────────────

export const memoryListResponseSchema = z.object({
  memories: z.array(userMemorySchema),
});
export type MemoryListResponse = z.infer<typeof memoryListResponseSchema>;

export const createMemoryBodySchema = z.object({
  kind: memoryKindSchema,
  text: z.string().min(1).max(MEMORY_TEXT_MAX_CHARS),
  /** Save for this project only (the person must be a member). Omitted = everywhere. */
  groupId: z.string().guid().optional(),
});
export type CreateMemoryBody = z.infer<typeof createMemoryBodySchema>;

export const updateMemoryBodySchema = z.object({
  text: z.string().min(1).max(MEMORY_TEXT_MAX_CHARS),
});
export type UpdateMemoryBody = z.infer<typeof updateMemoryBodySchema>;

export const memoryItemResponseSchema = z.object({
  memory: userMemorySchema,
  /** True when an identical memory already existed and was returned instead. */
  duplicate: z.boolean(),
});

export const memoryExportResponseSchema = z.object({
  exportedAt: z.string(),
  memoryCount: z.number().int(),
  memories: z.array(userMemorySchema),
});

// ── Import ───────────────────────────────────────────────────────────────────

/** Pasted text from another assistant; the server splits it into candidates. */
export const memoryImportPreviewBodySchema = z.object({
  text: z.string().trim().min(1).max(MEMORY_IMPORT_TEXT_MAX_CHARS),
});

/** `duplicate` = the person already holds a memory with this text. */
export const memoryImportCandidateStatusSchema = z.enum(['new', 'duplicate']);
export type MemoryImportCandidateStatus = z.infer<typeof memoryImportCandidateStatusSchema>;

export const memoryImportCandidateSchema = z.object({
  kind: memoryKindSchema,
  text: z.string().min(1).max(MEMORY_TEXT_MAX_CHARS),
  status: memoryImportCandidateStatusSchema,
});
export type MemoryImportCandidate = z.infer<typeof memoryImportCandidateSchema>;

export const memoryImportPreviewResponseSchema = z.object({
  candidates: z.array(memoryImportCandidateSchema),
  /** Room left before the person's caps — what the preview counts against. */
  remaining: z.object({
    entries: z.number().int(),
    chars: z.number().int(),
  }),
});
export type MemoryImportPreviewResponse = z.infer<typeof memoryImportPreviewResponseSchema>;

/** Import always writes to the general scope — no `groupId` per entry. */
export const memoryImportBodySchema = z.object({
  entries: z
    .array(createMemoryBodySchema.omit({ groupId: true }))
    .min(1)
    .max(MEMORY_MAX_ENTRIES),
});
export type MemoryImportBody = z.infer<typeof memoryImportBodySchema>;

/** Why an entry was not saved — `full`/`text` are the service's rejections. */
export const memoryImportSkipReasonSchema = z.enum(['duplicate', 'full', 'text']);
export type MemoryImportSkipReason = z.infer<typeof memoryImportSkipReasonSchema>;

export const memoryImportResponseSchema = z.object({
  created: z.number().int(),
  skipped: z.array(z.object({ text: z.string(), reason: memoryImportSkipReasonSchema })),
});
export type MemoryImportResponse = z.infer<typeof memoryImportResponseSchema>;

/**
 * The person's own export file, read leniently: only `kind` and `text` of each
 * entry matter, everything else is ignored. Not `memoryExportResponseSchema` —
 * exports from older builds carry no `origin` and would fail it.
 */
export const memoryImportFileSchema = z.object({
  memories: z.array(
    z.object({
      kind: memoryKindSchema,
      text: z.string(),
      /** Project entries are left out of the import — it writes general ones only. */
      groupId: z.string().nullable().optional(),
    })
  ),
});

export const memoryOkResponseSchema = z.object({ success: z.literal(true) });
export const memoryErrorResponseSchema = z.object({ message: z.string() });
