/**
 * In-memory stand-in for `threadPersistenceService.ts`, so the chat handler
 * can run in an integration test without Postgres.
 *
 * `vi.mock` with a factory replaces the module wholesale — every export the
 * real module has must exist here too, or a caller that imports it sees
 * `undefined` and throws at the call site instead of at mock-setup time.
 */

import { type NotebookSourceRef } from '@gruenerator/contracts';

import { type PersistedStep } from '../../services/agenticLoop/types.js';
import { parseRecordedOffer } from '../../services/artifactOffer.js';
import { TEMPORARY_THREAD_TITLE } from '../../services/temporaryThread.js';
import { type ThreadCloudFiles, NO_CLOUD_FILES } from '../../services/threadCloudFiles.js';
import {
  type ThreadMentionRefs,
  NO_MENTION_REFS,
  isEmptyThreadMentionRefs,
} from '../../services/threadMentionRefs.js';
import { type ThreadToolHistory } from '../../services/threadPersistenceService.js';
import {
  type ArtifactMetadataShape,
  toArtifacts,
  toRecipesUsed,
  toSources,
  toToolSteps,
  type ToolStepRow,
} from '../../services/threadToolProjections.js';

import type {
  SearchResult,
  ThreadToolContext,
} from '../../../../agents/langgraph/ChatGraph/types.js';
import type { UserProfile } from '../../../../services/user/types.js';
import type { AuthRequest } from '../../../auth/types.js';
import type express from 'express';

export interface FakeThread {
  id: string;
  userId: string;
  agentId: string | null;
  title: string | null;
  threadType: string;
  slugSuffix: string | null;
  lastMcpServerId: string | null;
  lastToolContext: ThreadToolContext | null;
  cloudFiles: ThreadCloudFiles | null;
  notebookSources: NotebookSourceRef[] | null;
  mentionRefs: ThreadMentionRefs | null;
  customSystemPrompt: string | null;
  customEnabledTools: Record<string, boolean> | null;
  /** Mirrors `chat_threads.is_temporary` („Temporärer Chat"). */
  isTemporary: boolean;
}

export interface FakeMessage {
  id: string;
  threadId: string;
  role: string;
  content: string | null;
  status?: string;
  metadata?: unknown;
  /** Author of the row (`chat_messages.user_id`); null = legacy row. */
  userId?: string | null;
  createdAt: Date;
}

export const threads = new Map<string, FakeThread>();
export const messages = new Map<string, FakeMessage>();

/** Recorded `persistSourcesOnFailure` calls, in call order — a test asserts on this. */
export const recordedSourcePersists: Array<{
  messageId: string;
  noticeText: string;
  searchResults: SearchResult[];
  researchQuery?: string;
}> = [];

/**
 * Thread ids the thread-keyed reads were called with, in call order. Lets a
 * test prove a read never ran for a thread the user may not write to.
 */
export const threadReads: Array<{ read: string; threadId: string }> = [];

const threadToolContextFixtures = new Map<string, ThreadToolContext | null>();
const threadArtifactFixtures = new Map<string, ThreadToolContext[]>();
const lastTurnArtifactFixtures = new Map<string, ThreadToolContext[]>();
const lastTurnToolStepFixtures = new Map<string, Array<{ toolName: string }>>();

export function messagesOf(threadId: string): FakeMessage[] {
  return Array.from(messages.values())
    .filter((m) => m.threadId === threadId)
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
}

export function resetThreadStore(): void {
  threads.clear();
  messages.clear();
  recordedSourcePersists.length = 0;
  threadReads.length = 0;
  threadToolContextFixtures.clear();
  threadArtifactFixtures.clear();
  lastTurnArtifactFixtures.clear();
  lastTurnToolStepFixtures.clear();
  cloudFilesReadFault.failNext = false;
}

/** Script `getThreadToolContext`'s return for a given thread (default: null). */
export function setThreadToolContextFixture(threadId: string, ctx: ThreadToolContext | null): void {
  threadToolContextFixtures.set(threadId, ctx);
}

/** Script `listThreadArtifacts` (newest first) for a thread that holds several. */
export function setThreadArtifactsFixture(threadId: string, list: ThreadToolContext[]): void {
  threadArtifactFixtures.set(threadId, list);
}

/** Script `lastTurnToolSteps` — the tool names the turn right before ran (default: none). */
export function setLastTurnToolStepsFixture(
  threadId: string,
  steps: ReadonlyArray<string | { toolName: string; result: Record<string, unknown> }>
): void {
  lastTurnToolStepFixtures.set(
    threadId,
    steps.map((step) => (typeof step === 'string' ? { toolName: step } : step))
  );
}

/** Script `lastTurnArtifacts` — what the turn right before produced (default: nothing). */
export function setLastTurnArtifactsFixture(threadId: string, list: ThreadToolContext[]): void {
  lastTurnArtifactFixtures.set(threadId, list);
}

export const getUser = (req: AuthRequest | express.Request): UserProfile | undefined =>
  (req as AuthRequest).user;

export async function insertThreadWithSlugRetry<T>(
  insert: (slugSuffix: string) => Promise<T>
): Promise<T> {
  return insert(crypto.randomUUID());
}

export async function createThread(
  userId: string,
  agentId: string,
  title?: string,
  threadType?: 'chat' | 'search' | 'notebook',
  options?: { temporary?: boolean }
): Promise<{
  id: string;
  user_id: string;
  agent_id: string;
  title: string | null;
  thread_type: string;
  slug_suffix: string | null;
}> {
  // A fresh id per call is load-bearing: fixed ids make thread-reap and
  // sameThread assertions structurally unable to fail.
  const id = crypto.randomUUID();
  const storedTitle = options?.temporary ? TEMPORARY_THREAD_TITLE : title || null;
  threads.set(id, {
    id,
    userId,
    agentId,
    title: storedTitle,
    threadType: threadType || 'chat',
    slugSuffix: crypto.randomUUID(),
    lastMcpServerId: null,
    lastToolContext: null,
    cloudFiles: null,
    notebookSources: null,
    mentionRefs: null,
    customSystemPrompt: null,
    customEnabledTools: null,
    isTemporary: options?.temporary === true,
  });
  return {
    id,
    user_id: userId,
    agent_id: agentId,
    title: storedTitle,
    thread_type: threadType || 'chat',
    slug_suffix: threads.get(id)?.slugSuffix ?? null,
  };
}

export async function ensureDocChatThread(
  docId: string,
  userId: string,
  agentId: string = 'gruenerator-universal'
): Promise<{ id: string }> {
  const id = crypto.randomUUID();
  threads.set(id, {
    id,
    userId,
    agentId,
    title: 'Dokument-Chat',
    threadType: 'chat',
    slugSuffix: crypto.randomUUID(),
    lastMcpServerId: null,
    lastToolContext: null,
    cloudFiles: null,
    notebookSources: null,
    mentionRefs: null,
    customSystemPrompt: null,
    customEnabledTools: null,
    isTemporary: false,
  });
  return { id };
}

export async function isThreadTemporary(threadId: string): Promise<boolean> {
  threadReads.push({ read: 'isThreadTemporary', threadId });
  return threads.get(threadId)?.isTemporary === true;
}

export async function createMessage(
  threadId: string,
  role: string,
  content: string | null,
  metadata?: Record<string, unknown>,
  userId?: string
): Promise<string> {
  const id = crypto.randomUUID();
  messages.set(id, {
    id,
    threadId,
    role,
    content,
    metadata,
    userId: userId ?? null,
    createdAt: new Date(),
  });
  return id;
}

export async function createPendingAssistantMessage(
  threadId: string,
  _userId?: string
): Promise<string> {
  const id = crypto.randomUUID();
  messages.set(id, {
    id,
    threadId,
    role: 'assistant',
    content: '',
    status: 'streaming',
    createdAt: new Date(),
  });
  return id;
}

export async function updatePendingAssistantText(messageId: string, text: string): Promise<void> {
  const row = messages.get(messageId);
  if (row && row.status === 'streaming') row.content = text;
}

export async function finalizeAssistantMessage(
  messageId: string,
  content: string | null,
  metadata?: Record<string, unknown>
): Promise<boolean> {
  const row = messages.get(messageId);
  if (!row) return false;
  row.content = content;
  row.metadata = metadata;
  row.status = 'complete';
  return true;
}

export async function persistSourcesOnFailure(
  messageId: string,
  noticeText: string,
  searchResults: SearchResult[],
  researchQuery?: string
): Promise<boolean> {
  if (searchResults.length === 0) return false;
  recordedSourcePersists.push({
    messageId,
    noticeText,
    searchResults,
    ...(researchQuery && { researchQuery }),
  });
  return finalizeAssistantMessage(messageId, noticeText, {
    searchResults,
    keptOnFailure: true,
    ...(researchQuery && { researchQuery }),
  });
}

export async function expirePendingApproval(threadId: string, _userId: string): Promise<void> {
  for (const row of messagesOf(threadId)) {
    const pending = (row.metadata as { pendingApproval?: { resolved?: unknown } } | undefined)
      ?.pendingApproval;
    if (pending && pending.resolved === false) pending.resolved = 'expired';
  }
}

export async function resolveToolGrant(
  threadId: string,
  _userId: string,
  serverId: string,
  scope: string
): Promise<void> {
  for (const row of messagesOf(threadId)) {
    const grants = (row.metadata as { toolGrants?: Array<Record<string, unknown>> } | undefined)
      ?.toolGrants;
    for (const g of grants ?? []) {
      if (g.serverId === serverId && g.resolved == null) g.resolved = scope;
    }
  }
}

export async function recordConfirmActionDecision(
  threadId: string,
  _userId: string,
  actionId: string,
  decision: { status: 'confirmed' | 'rejected' | 'expired'; resultUrl?: string | null }
): Promise<void> {
  for (const row of messagesOf(threadId)) {
    const cards = (row.metadata as { confirmActions?: Array<Record<string, unknown>> } | undefined)
      ?.confirmActions;
    for (const c of cards ?? []) {
      if (c.actionId === actionId && c.status === 'open') {
        c.status = decision.status;
        if (decision.resultUrl != null) c.resultUrl = decision.resultUrl;
      }
    }
  }
}

export async function getKeptResearchForRetry(
  _threadId: string,
  _query: string
): Promise<{ searchResults: SearchResult[] } | null> {
  return null;
}

export async function discardPendingAssistantIfEmpty(messageId: string): Promise<void> {
  const row = messages.get(messageId);
  // Only an untouched placeholder is discarded — a row with partial text is a
  // kept aborted turn, not a phantom bubble.
  if (row && row.status === 'streaming' && (row.content ?? '') === '') {
    messages.delete(messageId);
  }
}

export async function deleteEmptyStreamingRows(threadId: string): Promise<void> {
  for (const [id, row] of messages) {
    if (
      row.threadId === threadId &&
      row.role === 'assistant' &&
      row.status === 'streaming' &&
      (row.content ?? '') === ''
    ) {
      messages.delete(id);
    }
  }
}

/** Was Postgres bei `WHERE id = $2` mit einer nicht-uuid tut: 22P02. */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Mirrors the SQL: a NULL `user_id` (legacy row) counts as the thread owner's. */
function isAuthor(threadId: string, row: FakeMessage, authorId: string): boolean {
  return (row.userId ?? threads.get(threadId)?.userId) === authorId;
}

export async function deleteMessagesFrom(
  threadId: string,
  messageId: string,
  authorId: string
): Promise<number | 'not_author'> {
  // Ein Fake, der annimmt, was die echte Datenbank zurückweist, verbirgt genau
  // die Fehlerklasse, für die dieser Prüfstand da ist. Am 13.08.2026 schickte
  // der Client „Xa4ZTed" — einen Slug-Suffix — und der Turn brach mit 500 ab,
  // während der Fake hier brav 0 zurückgab.
  if (!UUID_RE.test(messageId)) {
    throw new Error(`Database query failed: invalid input syntax for type uuid: "${messageId}"`);
  }
  const anchor = messages.get(messageId);
  if (!anchor || anchor.threadId !== threadId) return 0;
  if (!isAuthor(threadId, anchor, authorId)) return 'not_author';
  let removed = 0;
  for (const [id, row] of messages) {
    if (row.threadId === threadId && row.createdAt.getTime() >= anchor.createdAt.getTime()) {
      messages.delete(id);
      removed++;
    }
  }
  // The caller (streamContext.ts) branches on `removed === 0` to fall back to
  // deleteTrailingAssistant, so the count — not just the deletion — must be right.
  return removed;
}

export async function deleteTrailingAssistant(
  threadId: string,
  authorId: string
): Promise<number | 'not_author'> {
  const threadMessages = messagesOf(threadId);
  const lastUser = [...threadMessages].reverse().find((m) => m.role === 'user');
  if (lastUser && !isAuthor(threadId, lastUser, authorId)) return 'not_author';
  const cutoff = lastUser ? lastUser.createdAt.getTime() : -Infinity;
  let removed = 0;
  for (const [id, row] of messages) {
    if (row.threadId === threadId && row.createdAt.getTime() > cutoff) {
      messages.delete(id);
      removed++;
    }
  }
  return removed;
}

export async function touchThread(_threadId: string): Promise<void> {
  // no-op
}

export async function getThreadLastMcpServer(
  threadId: string,
  _userId: string
): Promise<string | null> {
  return threads.get(threadId)?.lastMcpServerId ?? null;
}

export async function setThreadLastMcpServer(
  threadId: string,
  _userId: string,
  serverId: string
): Promise<void> {
  const row = threads.get(threadId);
  if (row) row.lastMcpServerId = serverId;
}

export async function getUserMessageTexts(threadId: string, limit = 20): Promise<string[]> {
  threadReads.push({ read: 'getUserMessageTexts', threadId });
  return messagesOf(threadId)
    .filter((m) => m.role === 'user' && m.content !== null)
    .map((m) => m.content as string)
    .slice(-limit);
}

export async function getThreadToolContext(threadId: string): Promise<ThreadToolContext | null> {
  threadReads.push({ read: 'getThreadToolContext', threadId });
  // The fixture, else what a turn wrote (`setThreadToolContext`) — one column, as in Postgres.
  return threadToolContextFixtures.get(threadId) ?? threads.get(threadId)?.lastToolContext ?? null;
}

export async function listThreadArtifacts(
  threadId: string,
  limit = 4
): Promise<ThreadToolContext[]> {
  const scripted = threadArtifactFixtures.get(threadId);
  if (scripted) return scripted.slice(0, limit);
  // An unscripted thread behaves like one holding just its tool-context slot —
  // which is what every test written before the list existed assumes.
  const tc = threadToolContextFixtures.get(threadId);
  if (tc) return [tc];
  // Neither scripted: what the thread's own turns persisted, through the real
  // projection — so a multi-turn test sees the artefact turn 1 built.
  return toArtifacts(assistantMetadataOf(threadId), limit);
}

/** The persisted assistant metadata of a thread, newest first. */
function assistantMetadataOf(threadId: string): ArtifactMetadataShape[] {
  return messagesOf(threadId)
    .filter((m) => m.role === 'assistant' && m.metadata && typeof m.metadata === 'object')
    .reverse()
    .map((m) => m.metadata as ArtifactMetadataShape);
}

/**
 * What the real `readThreadToolRows` selects: the assistant messages that carry
 * `tool_results`, newest first, and whether the newest is the last completed
 * assistant turn. Built from the messages this store already keeps, so a
 * scripted first turn that calls a tool leaves real steps for the second.
 */
function toolRowsOf(threadId: string): { rows: ToolStepRow[]; newestIsLastTurn: boolean } {
  const assistant = messagesOf(threadId)
    .filter((m) => m.role === 'assistant')
    .reverse();
  const withMetadata = assistant.filter((m) => m.metadata && typeof m.metadata === 'object');
  const lastComplete = assistant.find((m) => m.status === 'complete');
  return {
    rows: withMetadata.map((m) => m.metadata as ToolStepRow),
    newestIsLastTurn: withMetadata[0] !== undefined && withMetadata[0] === lastComplete,
  };
}

/**
 * The real module's one-read/many-projections door. Artifacts delegate to the
 * fixtures above, so a test that scripts them sees them whether the caller reads
 * through here or through `listThreadArtifacts`; tool steps and sources come
 * from the persisted assistant metadata through the real projections.
 */
export async function readThreadToolHistory(threadId: string): Promise<ThreadToolHistory> {
  threadReads.push({ read: 'readThreadToolHistory', threadId });
  const artifacts = await listThreadArtifacts(threadId, Number.MAX_SAFE_INTEGER);
  const { rows, newestIsLastTurn } = toolRowsOf(threadId);
  return {
    artifacts: (limit = 4) => artifacts.slice(0, limit),
    toolSteps: (limit = 6) => toToolSteps(rows, limit),
    lastTurnToolSteps: () =>
      (lastTurnToolStepFixtures.get(threadId) as PersistedStep[] | undefined) ??
      (newestIsLastTurn ? toToolSteps(rows.slice(0, 1), Number.MAX_SAFE_INTEGER) : []),
    lastTurnArtifacts: () =>
      lastTurnArtifactFixtures.get(threadId) ??
      (newestIsLastTurn
        ? toArtifacts(assistantMetadataOf(threadId).slice(0, 1), Number.MAX_SAFE_INTEGER)
        : []),
    lastTurnIntent: () => {
      const intent = newestIsLastTurn
        ? (rows[0] as { intent?: unknown } | undefined)?.intent
        : null;
      return typeof intent === 'string' ? intent : null;
    },
    lastTurnOffer: () =>
      newestIsLastTurn
        ? parseRecordedOffer((rows[0] as { offer?: unknown } | undefined)?.offer)
        : null,
    lastTurnRecipes: () =>
      newestIsLastTurn ? toRecipesUsed(rows[0] as { recipesUsed?: unknown } | undefined) : [],
    sources: (limit = 10) => toSources(rows, limit),
    lastGeneratedImageUrl: () => null,
  };
}

export async function setThreadToolContext(
  threadId: string,
  context: ThreadToolContext
): Promise<void> {
  const row = threads.get(threadId);
  if (row) row.lastToolContext = context;
}

/** Makes the next `getThreadCloudFiles` throw, as a transient Postgres error would. */
export const cloudFilesReadFault = { failNext: false };

export async function getThreadCloudFiles(
  threadId: string,
  userId: string
): Promise<ThreadCloudFiles> {
  threadReads.push({ read: 'getThreadCloudFiles', threadId });
  if (cloudFilesReadFault.failNext) {
    cloudFilesReadFault.failNext = false;
    throw new Error('simulated cloud_file_refs read failure');
  }
  const row = threads.get(threadId);
  return row?.userId === userId && row.cloudFiles ? row.cloudFiles : NO_CLOUD_FILES;
}

export async function setThreadCloudFiles(
  threadId: string,
  userId: string,
  files: ThreadCloudFiles
): Promise<void> {
  const row = threads.get(threadId);
  if (row?.userId === userId) row.cloudFiles = files;
}

export async function getThreadNotebookSources(
  threadId: string,
  userId: string
): Promise<NotebookSourceRef[]> {
  const row = threads.get(threadId);
  return row?.userId === userId && row.notebookSources ? row.notebookSources : [];
}

export async function setThreadNotebookSources(
  threadId: string,
  userId: string,
  refs: NotebookSourceRef[]
): Promise<void> {
  const row = threads.get(threadId);
  if (row?.userId === userId) row.notebookSources = refs.length > 0 ? refs : null;
}

export async function getThreadMentionRefs(
  threadId: string,
  userId: string
): Promise<ThreadMentionRefs> {
  const row = threads.get(threadId);
  return row?.userId === userId && row.mentionRefs ? row.mentionRefs : NO_MENTION_REFS;
}

export async function setThreadMentionRefs(
  threadId: string,
  userId: string,
  refs: ThreadMentionRefs
): Promise<void> {
  const row = threads.get(threadId);
  if (row?.userId === userId) row.mentionRefs = isEmptyThreadMentionRefs(refs) ? null : refs;
}

export async function getLastGeneratedImageUrl(_threadId: string): Promise<string | null> {
  return null;
}

export async function getRecentToolSteps(threadId: string, limit = 6): Promise<PersistedStep[]> {
  return toToolSteps(toolRowsOf(threadId).rows, limit);
}

export async function getRecentThreadSources(
  threadId: string,
  limit = 10
): Promise<SearchResult[]> {
  return toSources(toolRowsOf(threadId).rows, limit);
}

export interface ThreadSettings {
  custom_system_prompt: string | null;
  custom_enabled_tools: Record<string, boolean> | null;
}

export async function getThreadSettings(threadId: string): Promise<ThreadSettings | null> {
  const row = threads.get(threadId);
  if (!row) return null;
  return {
    custom_system_prompt: row.customSystemPrompt,
    custom_enabled_tools: row.customEnabledTools,
  };
}

export async function updateThreadSettings(
  threadId: string,
  _userId: string,
  settings: {
    customSystemPrompt?: string | null;
    customEnabledTools?: Record<string, boolean> | null;
  }
): Promise<boolean> {
  const row = threads.get(threadId);
  if (!row) return false;
  if (settings.customSystemPrompt !== undefined)
    row.customSystemPrompt = settings.customSystemPrompt;
  if (settings.customEnabledTools !== undefined)
    row.customEnabledTools = settings.customEnabledTools;
  return true;
}
