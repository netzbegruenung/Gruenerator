import { type RoleRef } from '@gruenerator/contracts';
import { type InferSelectModel } from 'drizzle-orm';
import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { type ThreadToolContext } from '../../agents/langgraph/ChatGraph/types.js';

export const chatThreads = pgTable(
  'chat_threads',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    user_id: uuid('user_id'),
    agent_id: varchar('agent_id', { length: 100 }).notNull().default('gruenerator-universal'),
    title: varchar('title', { length: 255 }),
    status: varchar('status', { length: 20 }).default('regular'),
    created_at: timestamp('created_at', { withTimezone: true }).defaultNow(),
    updated_at: timestamp('updated_at', { withTimezone: true }).defaultNow(),
    deleted_at: timestamp('deleted_at', { withTimezone: true }),
    permissions: jsonb('permissions').$type<Record<string, unknown>>().default({}),
    is_public: boolean('is_public').default(false),
    compaction_summary: text('compaction_summary'),
    compacted_up_to_message_id: uuid('compacted_up_to_message_id'),
    compaction_updated_at: timestamp('compaction_updated_at', { withTimezone: true }),
    thread_type: varchar('thread_type', { length: 20 }).default('chat'),
    custom_system_prompt: text('custom_system_prompt'),
    custom_enabled_tools: jsonb('custom_enabled_tools').$type<Record<string, unknown>>(),
    // Die im Thread gewählte Rolle. Katalogrollen haben keinen eigenen
    // Prompttext (der ist parteiintern), also ist diese Referenz das Einzige,
    // woran der Thread seinen Rollen-Modus nach einem Neuladen wiedererkennt.
    role_ref: jsonb('role_ref').$type<RoleRef>(),
    notebook_collection_id: varchar('notebook_collection_id', { length: 255 }),
    notebook_collection_ids: jsonb('notebook_collection_ids').$type<string[]>(),
    doc_id: uuid('doc_id'),
    // Auto-generated + user-editable topic tags for sidebar filtering/search.
    tags: jsonb('tags').$type<string[]>().notNull().default([]),
    // Stable 6-char key for Notion-style thread URLs (/chat/<titel>-<suffix>).
    slug_suffix: text('slug_suffix'),
    // Link-Freigabe: 'authenticated' = lesbar für jede angemeldete Person mit
    // dem /chat/geteilt/<slug>-Link. Nicht is_public (das gewährt Schreibzugriff).
    share_mode: text('share_mode').notNull().default('private'),
    // Kalender- oder Meeting-Inhalte gelesen: Langfuse bekommt keinen Inhalt mehr.
    holds_private_content: boolean('holds_private_content').notNull().default(false),
    // Sticky MCP scope: last connected server the loop was scoped to, so an
    // unscoped follow-up re-scopes to it instead of fanning out. No FK (loose).
    // TEXT, not uuid: managed connectors are `system-<key>`.
    last_mcp_server_id: text('last_mcp_server_id'),
    // Generalised tool memory: which tool family the last substantive turn used
    // ({kind, ref?, label?}) — injected into the classifier so vague follow-ups
    // route back to the same tool (mentions are stripped from message text).
    last_tool_context: jsonb('last_tool_context').$type<ThreadToolContext>(),
    // Cloud files (@wolke / @connect) picked in this thread — refs only, the
    // file is re-read every turn (#4112). See routes/chat/services/threadCloudFiles.ts.
    cloud_file_refs: jsonb('cloud_file_refs').$type<{ wolke: unknown[]; connect: unknown[] }>(),
    // Notebook documents handed from the reader to the chat — refs only, access
    // re-checked every turn. See routes/chat/services/threadNotebookSources.ts.
    notebook_source_refs: jsonb('notebook_source_refs').$type<unknown[]>(),
    // @doc, saved-text and @link picks — refs only, read again every turn (#4861).
    // See routes/chat/services/threadMentionRefs.ts.
    mention_refs: jsonb('mention_refs').$type<{
      texts: unknown[];
      docs: unknown[];
      links: unknown[];
    }>(),
    // Home "Space" (a group) this thread is filed in. NULL = unfiled. FK →
    // groups(id) ON DELETE SET NULL. A thread has one home space (personal or
    // team); it can additionally be shared to more spaces via group_content_shares.
    group_id: uuid('group_id'),
    // Temporärer Chat: not listed, no memory, never in search or recall,
    // hard-deleted 24 h after the last message (temporaryThreadSweeper).
    is_temporary: boolean('is_temporary').notNull().default(false),
    // „Chat behalten“: when a temporary chat became a regular one. What was
    // written before stays out of the memory (chatHistorySource, memoryReviewStage).
    kept_at: timestamp('kept_at', { withTimezone: true }),
    // Grünerator Friends: the one persistent thread of a person with a friend
    // (`friendIdSchema`). Not listed under "Chats" (threadsContractRouter).
    friend_id: text('friend_id'),
    // KI-Seitenleiste im Sites-Editor: one thread per person and site
    // (`user_sites.id`). Not listed under "Chats"; hard-deleted like doc threads.
    site_id: uuid('site_id'),
    /** `creationOriginSchema`; NULL on rows from before 12/2026. */
    created_via: text('created_via').default('ui'),
  },
  (t) => [
    index('idx_chat_threads_tags').using('gin', t.tags),
    index('idx_chat_threads_group_id').on(t.group_id),
  ]
);

export const chatMessages = pgTable('chat_messages', {
  id: uuid('id').primaryKey().defaultRandom(),
  thread_id: uuid('thread_id'),
  role: varchar('role', { length: 20 }).notNull(),
  user_id: uuid('user_id'),
  content: text('content'),
  tool_calls: jsonb('tool_calls').$type<Record<string, unknown>[]>(),
  tool_results: jsonb('tool_results').$type<Record<string, unknown>[]>(),
  status: varchar('status', { length: 20 }).notNull().default('complete'),
  created_at: timestamp('created_at', { withTimezone: true }).defaultNow(),
});

export const chatThreadAttachments = pgTable(
  'chat_thread_attachments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    thread_id: uuid('thread_id'),
    message_id: uuid('message_id'),
    user_id: uuid('user_id').notNull(),
    name: text('name').notNull(),
    mime_type: text('mime_type').notNull(),
    size_bytes: bigint('size_bytes', { mode: 'number' }).notNull(),
    is_image: boolean('is_image').default(false),
    // From OCR extraction (PDFs only) — display metadata for attachment chips.
    page_count: integer('page_count'),
    extracted_text: text('extracted_text'),
    summary: text('summary'),
    // Raw file bytes (base64) for tabular attachments only — lets the in-browser
    // pandas interpreter be rehydrated after a thread reload / on another device.
    file_data: text('file_data'),
    // Upload-time AcroForm verdict for PDFs (every PDF ≤ 8 MB keeps its bytes).
    pdf_fillable: boolean('pdf_fillable').notNull().default(false),
    // Qdrant document id when a large prose doc was chunked+embedded — follow-up
    // turns retrieve it via RAG instead of re-injecting its truncated full text.
    document_id: uuid('document_id'),
    // md5 over the trimmed extracted text (name + size for binaries). Backed by
    // a partial UNIQUE index on (thread_id, content_hash): re-sending the same
    // file on a later turn must not create a second row — it would reach the
    // model twice and pay for a second summary.
    content_hash: text('content_hash'),
    created_at: timestamp('created_at', { withTimezone: true }).defaultNow(),
  },
  (t) => [
    index('idx_thread_attachments_message_id').on(t.message_id),
    uniqueIndex('idx_thread_attachments_content').on(t.thread_id, t.content_hash),
  ]
);

/**
 * Maps chat sharepic variants to their lazily-minted canvas documents.
 * `is_active` marks the variant the sharepic_edit intent targets when no
 * explicit currentSharepic selection arrives with the request. Mirrors
 * `migrations/create_chat_thread_canvases.sql`.
 */
export const chatThreadCanvases = pgTable('chat_thread_canvases', {
  id: uuid('id').primaryKey().defaultRandom(),
  thread_id: uuid('thread_id').notNull(), // FK → chat_threads.id (ON DELETE CASCADE)
  variant_id: text('variant_id').notNull(),
  canvas_id: uuid('canvas_id').notNull(), // FK → collaborative_documents.id (ON DELETE CASCADE)
  canvas_type: text('canvas_type').notNull(),
  is_active: boolean('is_active').notNull().default(false),
  created_at: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updated_at: timestamp('updated_at', { withTimezone: true }).defaultNow(),
});

/**
 * Thread-pinned refs of a team-chat member other than the owner (#5675): the
 * owner keeps the columns on `chat_threads`. Mirrors
 * `migrations/zz_20261116b_chat_thread_member_refs.sql`.
 */
export const chatThreadMemberRefs = pgTable('chat_thread_member_refs', {
  thread_id: uuid('thread_id').notNull(), // FK → chat_threads.id (ON DELETE CASCADE)
  user_id: uuid('user_id').notNull(), // FK → profiles.id (ON DELETE CASCADE)
  cloud_file_refs: jsonb('cloud_file_refs').$type<{ wolke: unknown[]; connect: unknown[] }>(),
  notebook_source_refs: jsonb('notebook_source_refs').$type<unknown[]>(),
  mention_refs: jsonb('mention_refs'),
  last_mcp_server_id: text('last_mcp_server_id'),
  updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Maps chat threads to the subtitler projects ("reels") edited in them.
 * Written by the chat reel-edit branch, which was removed; the table is kept
 * as data (no code reads or writes it). Mirrors
 * `migrations/create_chat_thread_reels.sql`.
 */
export const chatThreadReels = pgTable('chat_thread_reels', {
  id: uuid('id').primaryKey().defaultRandom(),
  thread_id: uuid('thread_id').notNull(), // FK → chat_threads.id (ON DELETE CASCADE)
  project_id: uuid('project_id').notNull(), // FK → subtitler_projects.id (ON DELETE CASCADE)
  is_active: boolean('is_active').notNull().default(false),
  created_at: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updated_at: timestamp('updated_at', { withTimezone: true }).defaultNow(),
});

export type ChatThread = InferSelectModel<typeof chatThreads>;
export type ChatMessage = InferSelectModel<typeof chatMessages>;
export type ChatThreadAttachment = InferSelectModel<typeof chatThreadAttachments>;
export type ChatThreadCanvas = InferSelectModel<typeof chatThreadCanvases>;
export type ChatThreadReel = InferSelectModel<typeof chatThreadReels>;
export type ChatThreadMemberRefs = InferSelectModel<typeof chatThreadMemberRefs>;
