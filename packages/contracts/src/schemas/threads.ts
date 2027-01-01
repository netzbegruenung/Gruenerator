/**
 * Zod schemas for chat thread endpoints.
 * Consumed by threadsContract + the ts-rest threadsContractRouter (the sole
 * handler for /api/chat-service/threads).
 */
import { z } from 'zod';

import { threadBriefingSchema } from './briefing.js';
import { roleRefSchema } from './roleRef.js';
import { sharepicSpecSchema } from './sharepicCreator/spec.js';

// ── Shared sub-schemas ──────────────────────────────────────────────────────

/**
 * `chat_threads.status`. The column is a plain VARCHAR with no CHECK, so this
 * enum is the only thing that closes the set — which is why it lives here once
 * instead of being spelled out at each of its call sites.
 */
export const threadStatusSchema = z.enum(['regular', 'archived']);

export type ThreadStatus = z.infer<typeof threadStatusSchema>;

export const lastMessageSchema = z.object({
  content: z.string(),
  role: z.string(),
  created_at: z.string(), // ISO date string over the wire
});

export const threadSchema = z.object({
  id: z.string(),
  userId: z.string(),
  agentId: z.string(),
  title: z.string().nullable(),
  status: z.string(),
  threadType: z.string(),
  notebookCollectionId: z.string().nullable(),
  // Every collection a notebook thread asked; `notebookCollectionId` is only
  // the first of them. Optional (F0): older servers do not send it.
  notebookCollectionIds: z.array(z.string()).nullable().optional(),
  // Home Space (group) this thread is filed in (null = unfiled).
  groupId: z.string().nullable(),
  tags: z.array(z.string()).default([]),
  slugSuffix: z.string().nullable(),
  // How the caller sees this thread: own / per-user permission / via a group
  // share. Optional (F0): older clients tolerate absence.
  accessType: z.enum(['owner', 'shared', 'group']).nullable().optional(),
  // True when the caller's only grant is a read-only group share — the
  // sidebar routes such threads to the archive view instead of the live chat.
  readOnly: z.boolean().nullable().optional(),
  // Display name of the thread's owner (profiles.display_name); null when the
  // profile has none. Optional (F0): older servers do not send it.
  ownerName: z.string().nullable().optional(),
  // True when the thread is a team chat: shared into its own Projekt with read
  // and write. Optional (F0): older servers do not send it.
  teamShared: z.boolean().optional(),
  // True when the thread is shared with anyone at all (a readable group share,
  // per-user permissions, a link, or public) — it then needs the live-sync room
  // even though it is no team chat. Optional (F0): older servers do not send it.
  shared: z.boolean().optional(),
  // True when a sharepic was made in this chat (sidebar icon). Optional (F0):
  // older servers do not send it.
  hasSharepic: z.boolean().optional(),
  createdAt: z.string(), // ISO date string
  updatedAt: z.string(),
  lastMessage: lastMessageSchema.nullable().optional(),
  // Set when this thread is a daily briefing ("Tagesbriefing"). Optional (F0):
  // older servers do not send it.
  briefing: threadBriefingSchema.nullable().optional(),
  // „Temporärer Chat": not in the list, no memory, never in search or recall,
  // hard-deleted 24 h after the last message. Only a lookup by `threadId` /
  // `slugSuffix` returns such a thread. Optional (F0): older servers omit it.
  temporary: z.boolean().optional(),
  // Grünerator Friends: the friend this thread belongs to. Like a temporary
  // chat, only a lookup by id or slug returns it. Optional (F0).
  // A plain string, not `friendIdSchema`: a client must not reject a list that
  // carries a friend it predates.
  friendId: z.string().nullable().optional(),
});

/** Fixed title of a „Temporärer Chat" — it never gets a generated one. */
export const TEMPORARY_CHAT_TITLE = 'Temporärer Chat';

// ── Request bodies ──────────────────────────────────────────────────────────

export const createThreadBodySchema = z.object({
  title: z.string().optional(),
  agentId: z.string().optional(),
  threadType: z.string().optional(),
  // File the new thread into a Projekt from the start, so its first turn
  // already sees the Projekt's context (instructions, files, notebooks).
  groupId: z.string().optional(),
  // Start the chat „Für das Team": the thread is shared into `groupId` with
  // read + write in the same transaction. Team Projekte only.
  teamShared: z.boolean().optional(),
  // Start a „Temporärer Chat" (see `threadSchema.temporary`). Rejected together
  // with `teamShared`; allowed with `groupId`.
  temporary: z.boolean().optional(),
});

export const patchThreadBodySchema = z.object({
  threadId: z.string(),
  title: z.string().optional(),
  status: threadStatusSchema.optional(),
  tags: z.array(z.string()).optional(),
  // File the thread into a Space (group), or null to remove it from its space.
  groupId: z.string().nullable().optional(),
});

export const patchThreadSettingsBodySchema = z.object({
  customSystemPrompt: z.string().nullable().optional(),
  customEnabledTools: z.record(z.string(), z.boolean()).nullable().optional(),
  // Die gewählte Rolle. Eine Katalogrolle bringt keinen `customSystemPrompt`
  // mit — ohne dieses Feld hätte der Thread nichts, woran er den Rollen-Modus
  // nach einem Neuladen wiedererkennt, und fiele stumm auf „Chat" zurück.
  roleRef: roleRefSchema.nullable().optional(),
});

/**
 * Query of `GET /api/chat-service/threads`. Every field opts in (F0): without
 * any of them the route answers with the whole list, as shipped clients expect.
 * - `limit` + `before` page the list newest-first; `before` is the keyset cursor
 *   `<updatedAt ISO>|<thread id>` of the last row of the previous page.
 * - `threadId` / `slugSuffix` look up one thread the caller can read (same access
 *   rules): the sidebar only holds the loaded pages, so a deep link or a
 *   notification may name a thread that is not among them.
 */
export const listThreadsQuerySchema = z.object({
  status: threadStatusSchema.optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
  before: z.string().max(100).optional(),
  threadId: z.string().uuid().optional(),
  slugSuffix: z
    .string()
    .regex(/^[A-Za-z0-9]{1,32}$/)
    .optional(),
});

// ── Response schemas ────────────────────────────────────────────────────────

export const threadListResponseSchema = z.array(threadSchema);

export const createThreadResponseSchema = z.object({
  id: z.string(),
  userId: z.string(),
  agentId: z.string(),
  title: z.string().nullable(),
  slugSuffix: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  // Echoes `createThreadBodySchema.temporary`. Optional (F0).
  temporary: z.boolean().optional(),
});

export const patchThreadResponseSchema = z.object({
  id: z.string(),
  userId: z.string(),
  agentId: z.string(),
  title: z.string().nullable(),
  status: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const threadSettingsResponseSchema = z.object({
  customSystemPrompt: z.string().nullable(),
  customEnabledTools: z.record(z.string(), z.boolean()).nullable(),
  roleRef: roleRefSchema.nullable(),
});

export const generateTitleResponseSchema = z.object({
  status: z.enum(['accepted', 'skipped']),
  reason: z.string().optional(),
  /** The title that reached the database, so the caller can show it right away.
   *  Null — never absent — when nothing was written: no usable text yet, the
   *  thread was renamed meanwhile, or the request was skipped. */
  title: z.string().nullable(),
});

export type GenerateTitleResponse = z.infer<typeof generateTitleResponseSchema>;

/** „Chat behalten": the thread as the sidebar should show it from now on. */
export const keepThreadResponseSchema = z.object({
  threadId: z.string(),
  title: z.string().nullable(),
});
export type KeepThreadResponse = z.infer<typeof keepThreadResponseSchema>;

export const errorResponseSchema = z.object({
  error: z.string(),
});

/** An error with a machine-readable `code` (e.g. `team_chat_needs_team_project`). */
export const codedErrorResponseSchema = errorResponseSchema.extend({
  code: z.string().optional(),
});

export const successResponseSchema = z.object({
  success: z.literal(true),
});

/** `trashed: false` — the thread was removed outright (empty, or a doc chat), so there is nothing to restore. */
export const deleteThreadResponseSchema = successResponseSchema.extend({
  trashed: z.boolean(),
});
export type DeleteThreadResponse = z.infer<typeof deleteThreadResponseSchema>;

/** Raw bytes (base64) of a thread's tabular attachments, used to rehydrate the
 *  in-browser pandas interpreter after a reload. */
export const tabularFileSchema = z.object({
  name: z.string(),
  mimeType: z.string(),
  data: z.string(),
});

export const tabularFilesResponseSchema = z.object({
  files: z.array(tabularFileSchema),
});

/** The vision review's correction of a chat creator sharepic, saved after the turn. */
export const saveReviewedSharepicBodySchema = z.object({
  creatorSpec: sharepicSpecSchema,
});
/** One confirmed alt text of a chat sharepic image (#6269): which version, which slide. */
export const saveSharepicAltTextBodySchema = z.object({
  version: z.number().int().min(0),
  slide: z.number().int().min(0),
  text: z.string().trim().min(1).max(1000),
});
export type SaveSharepicAltTextBody = z.infer<typeof saveSharepicAltTextBodySchema>;
export type SaveReviewedSharepicBody = z.infer<typeof saveReviewedSharepicBodySchema>;
