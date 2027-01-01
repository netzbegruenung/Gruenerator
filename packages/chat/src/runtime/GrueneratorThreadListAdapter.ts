'use client';

import { TEMPORARY_CHAT_TITLE } from '@gruenerator/contracts';
import {
  getContractsClient,
  isServerRestarting,
  isUnauthorizedError,
} from '@gruenerator/shared/api';
import { clampThreadTitle, sanitizeMentionTokens } from '@gruenerator/shared/utils';
import { createAssistantStream } from 'assistant-stream';

import { notifyWarning } from '../lib/notify';
import { useAgentStore } from '../stores/chatStore';
import { useComputerUseStore } from '../stores/computerUseStore';

import type { ChatApiClient } from '../context/ChatContext';
import type { RemoteThreadListAdapter, ThreadMessage } from '@assistant-ui/react';
import type { DeleteThreadResponse, GenerateTitleResponse } from '@gruenerator/contracts';

interface ApiThread {
  id: string;
  userId: string;
  agentId: string;
  title: string | null;
  status?: string;
  threadType?: string;
  notebookCollectionId?: string | null;
  notebookCollectionIds?: string[] | null;
  groupId?: string | null;
  tags?: string[];
  hasSharepic?: boolean;
  slugSuffix?: string | null;
  accessType?: 'owner' | 'shared' | 'group' | null;
  teamShared?: boolean;
  shared?: boolean;
  readOnly?: boolean | null;
  briefing?: { day: string; unread: boolean } | null;
  temporary?: boolean;
  createdAt: string;
  updatedAt: string;
  lastMessage?: {
    content: string;
    role: string;
    created_at: string;
  } | null;
}

export interface ExternalThreadEntry {
  remoteId: string;
  title: string;
  externalId: string;
  updatedAt: string;
}

const EXTERNAL_PREFIX = 'notebook:';

// Module-level thread type cache — populated by list() and accessible by ThreadListItem
const threadTypeCache = new Map<string, string>();
/** Every collection a notebook thread asked, the primary one first. */
const notebookCollectionCache = new Map<string, string[]>();
const threadTagsCache = new Map<string, string[]>();
// Slug + agent caches for URL routing (ChatThreadRouting): remoteId ↔ slugSuffix
// and remoteId → agentId, populated by list()/fetch()/initialize().
const threadSlugCache = new Map<string, string>();
const slugToThreadCache = new Map<string, string>();
const threadAgentCache = new Map<string, string>();

export function getThreadType(remoteId: string): string {
  return threadTypeCache.get(remoteId) || 'chat';
}

/**
 * All collections a notebook thread asked. An aggregate notebook asks several,
 * and only the full set names it: its first collection alone belongs to a
 * narrower notebook.
 */
export function getNotebookCollectionIds(remoteId: string): string[] {
  return notebookCollectionCache.get(remoteId) ?? [];
}

export function getThreadSlugSuffix(remoteId: string): string | null {
  return threadSlugCache.get(remoteId) ?? null;
}

export function resolveThreadBySlugSuffix(suffix: string): string | null {
  return slugToThreadCache.get(suffix) ?? null;
}

/**
 * Resolves a slug whose thread is not in the loaded pages (deep link, shared
 * URL, notification) with a one-thread lookup. Registered by the adapter, which
 * owns the API client. Null when the server has no such thread for this user.
 */
let slugLookup: ((suffix: string) => Promise<string | null>) | null = null;

export async function lookupThreadBySlugSuffix(suffix: string): Promise<string | null> {
  return (await slugLookup?.(suffix)) ?? null;
}

export function getThreadAgentId(remoteId: string): string | null {
  return threadAgentCache.get(remoteId) ?? null;
}

// Share metadata for sidebar rendering (badges + read-only routing). Absent
// entries default to owner/writable, so nothing changes before list() lands
// or against an older server that doesn't send the fields.
const threadAccessTypeCache = new Map<string, 'owner' | 'shared' | 'group'>();
const threadReadOnlyCache = new Set<string>();
// Own threads that carry a group share (team chats). Together with a non-owner
// access type this is what opens the live-sync socket.
const threadTeamSharedCache = new Set<string>();
// Threads shared with anyone (person, link, public, any group): the owner needs
// the live-sync room for those too, as before team chats existed.
const threadSharedCache = new Set<string>();

/** A thread other people write into: someone else's, or shared with a group. */
export function isThreadCollaborative(remoteId: string): boolean {
  return (
    threadTeamSharedCache.has(remoteId) ||
    threadSharedCache.has(remoteId) ||
    getThreadAccessType(remoteId) !== 'owner'
  );
}

/** A Projekt chat the whole team writes in (own team chat or via the group share). */
export function isThreadTeamChat(remoteId: string): boolean {
  return threadTeamSharedCache.has(remoteId) || getThreadAccessType(remoteId) === 'group';
}

export function getThreadAccessType(remoteId: string): 'owner' | 'shared' | 'group' {
  return threadAccessTypeCache.get(remoteId) ?? 'owner';
}

export function isThreadReadOnly(remoteId: string): boolean {
  return threadReadOnlyCache.has(remoteId);
}

/** A thread this client just created as a team chat: opens the live-sync
 *  channel for the creator now, not only after the next list() refresh. */
export function markThreadTeamShared(remoteId: string): void {
  threadTeamSharedCache.add(remoteId);
  tagListeners.forEach((l) => l());
}

/** Test seam: what list() records about a thread's sharing. */
export function cacheThreadShareMetaForTest(
  remoteId: string,
  meta: { accessType: 'owner' | 'shared' | 'group'; teamShared: boolean; shared?: boolean }
): void {
  if (meta.shared) threadSharedCache.add(remoteId);
  else threadSharedCache.delete(remoteId);
  threadAccessTypeCache.set(remoteId, meta.accessType);
  if (meta.teamShared) threadTeamSharedCache.add(remoteId);
  else threadTeamSharedCache.delete(remoteId);
  tagListeners.forEach((l) => l());
}

// „Temporärer Chat" threads. The server never lists them, so this is fed only
// by the one-thread lookups (reload, deep link) and by `initialize`.
const temporaryThreadCache = new Set<string>();

/** A „Temporärer Chat": not in the history, no memory, deleted after 24 h. */
export function isThreadTemporary(remoteId: string): boolean {
  return temporaryThreadCache.has(remoteId);
}

/** „Chat behalten" went through: from now on a regular thread. The caller
 *  reloads the list, which brings the new title. */
export function markThreadKept(remoteId: string): void {
  if (temporaryThreadCache.delete(remoteId)) tagListeners.forEach((l) => l());
}

// Threads a sharepic was made in; draws the sharepic icon on the row.
const sharepicThreadCache = new Set<string>();

export function threadHasSharepic(remoteId: string): boolean {
  return sharepicThreadCache.has(remoteId);
}

/** A sharepic was just made in this thread: show the icon before the next list(). */
export function markThreadSharepic(remoteId: string): void {
  if (sharepicThreadCache.has(remoteId)) return;
  sharepicThreadCache.add(remoteId);
  tagListeners.forEach((l) => l());
}

// Tagesbriefing threads that were not opened yet; drives the "Neu" badge.
const unreadBriefingCache = new Set<string>();

export function isBriefingUnread(remoteId: string): boolean {
  return unreadBriefingCache.has(remoteId);
}

/**
 * The person opened a briefing thread: flip the badge now, tell the server in
 * the background (it clears the bell notification too). Returns whether a
 * request went out; a failure is swallowed — the next list() restores the badge.
 */
export async function markBriefingOpened(remoteId: string): Promise<boolean> {
  if (!unreadBriefingCache.delete(remoteId)) return false;
  tagListeners.forEach((l) => l());
  try {
    await getContractsClient().briefing.opened({ params: { threadId: remoteId } });
    return true;
  } catch {
    return false;
  }
}

// Whether the most recent list() call failed (network/5xx/401) rather than
// genuinely resolving to "no such thread". assistant-ui's core swallows
// getLoadThreadsPromise() rejections internally (logs + resolves with the
// list unchanged), so callers like ChatThreadRouting can't tell a transient
// fetch failure apart from a real empty result unless we track it ourselves.
let lastListFetchFailed = false;

export function didLastThreadListFetchFail(): boolean {
  return lastListFetchFailed;
}

function cacheThreadSlug(remoteId: string, suffix: string | null | undefined): void {
  if (!suffix) return;
  threadSlugCache.set(remoteId, suffix);
  slugToThreadCache.set(suffix, remoteId);
}

/**
 * Drop every routing cache entry for a thread. Called from `delete()` so a
 * deleted thread's slug cannot be re-resolved by the routing effect: that
 * would start a switch to a slot the delete's optimistic update just hid.
 */
function forgetThreadCaches(remoteId: string): void {
  const suffix = threadSlugCache.get(remoteId);
  if (suffix && slugToThreadCache.get(suffix) === remoteId) slugToThreadCache.delete(suffix);
  threadSlugCache.delete(remoteId);
  threadTypeCache.delete(remoteId);
  notebookCollectionCache.delete(remoteId);
  threadAgentCache.delete(remoteId);
  threadGroupCache.delete(remoteId);
  threadTagsCache.delete(remoteId);
  threadAccessTypeCache.delete(remoteId);
  threadReadOnlyCache.delete(remoteId);
  threadTeamSharedCache.delete(remoteId);
  unreadBriefingCache.delete(remoteId);
  sharepicThreadCache.delete(remoteId);
  temporaryThreadCache.delete(remoteId);
}

const EMPTY_TAGS: readonly string[] = [];

export function getThreadTags(remoteId: string): string[] {
  return (threadTagsCache.get(remoteId) ?? EMPTY_TAGS) as string[];
}

// Subscribers (ThreadListItem via useSyncExternalStore) re-render when a
// thread's tags change — either from a list() refresh or an inline edit. This
// keeps pills fresh without a per-item useState that would freeze the value at
// mount and show a recycled item's stale tags.
const tagListeners = new Set<() => void>();

export function subscribeThreadTags(cb: () => void): () => void {
  tagListeners.add(cb);
  return () => tagListeners.delete(cb);
}

function sameTags(a: readonly string[] | undefined, b: readonly string[]): boolean {
  if (!a || a.length !== b.length) return false;
  return a.every((t, i) => t === b[i]);
}

/** Write tags into the cache and notify subscribers only when they changed,
 *  so a no-op list() refresh doesn't churn re-renders. Preserves the array
 *  reference on equality so useSyncExternalStore snapshots stay stable. */
function updateThreadTagsCache(remoteId: string, tags: string[]): void {
  if (sameTags(threadTagsCache.get(remoteId), tags)) return;
  threadTagsCache.set(remoteId, tags);
  tagListeners.forEach((l) => l());
}

export { requestThreadListReload, subscribeThreadListReload } from './threadListReload';

/** Update the local tags cache after an edit so the sidebar reflects it
 *  without waiting for the next list() refresh. */
export function setThreadTagsCache(remoteId: string, tags: string[]): void {
  updateThreadTagsCache(remoteId, tags);
}

// Projekt a thread is filed in (chat_threads.group_id), for the chat's
// "Projekt / Titel" crumb. Same listener channel as the tags cache.
const threadGroupCache = new Map<string, string | null>();

export function getThreadGroupId(remoteId: string): string | null {
  return threadGroupCache.get(remoteId) ?? null;
}

/** Record where a thread is filed (list(), creation, or a move) and notify
 *  subscribers only on a real change. */
export function setThreadGroupId(remoteId: string, groupId: string | null): void {
  if ((threadGroupCache.get(remoteId) ?? null) === groupId) return;
  threadGroupCache.set(remoteId, groupId);
  tagListeners.forEach((l) => l());
}

function isExternal(remoteId: string) {
  return remoteId.startsWith(EXTERNAL_PREFIX);
}

// Threads whose title side effects (PATCH + generate-title POST) already ran.
const titleGeneratedFor = new Set<string>();

/**
 * First-sentence title from the opening user message, or null when that message
 * carries no text of its own.
 *
 * Null is a real answer, not a failure: pasted text travels as a file part
 * (GrueneratorAttachmentAdapter), so a paste-and-send turn has no text part at
 * all. Naming it "Neue Unterhaltung" here looked like a title and stopped the
 * server from ever supplying a real one — the caller asks the backend instead.
 */
function deriveLocalTitle(messages: readonly ThreadMessage[]): string | null {
  const firstUserMsg = messages.find((m) => m.role === 'user');
  if (!firstUserMsg) return null;

  // flatMap over the discriminated union rather than a hand-written type
  // predicate: the `p.type === 'text'` branch narrows `p` on its own, so the
  // part's shape stays owned by assistant-ui instead of being restated here.
  // Mention tokens become "@Label", as on the server: the raw token would put
  // the id into the sidebar, and a named thread is never retitled.
  const fullText = sanitizeMentionTokens(
    firstUserMsg.content.flatMap((p) => (p.type === 'text' ? [p.text] : [])).join(' '),
    'label'
  ).trim();
  if (!fullText) return null;

  const sentenceEnd = fullText.search(/[.!?]/);
  const title = sentenceEnd > 0 ? fullText.slice(0, sentenceEnd) : fullText;
  return clampThreadTitle(title);
}

/**
 * Feed the per-thread caches (type, agent, slug, sharing, filing) from one API
 * row. Shared by the list pages, the single-thread lookup and the slug lookup:
 * a thread opened from outside the loaded pages needs the same entries as one
 * in the sidebar. Returns whether share metadata changed (listeners to notify).
 */
function populateThreadCaches(t: ApiThread): boolean {
  let shareMetaChanged = false;
  threadTypeCache.set(t.id, t.threadType || 'chat');
  if (t.notebookCollectionId) {
    // Older servers send only the primary collection.
    notebookCollectionCache.set(
      t.id,
      t.notebookCollectionIds?.length ? t.notebookCollectionIds : [t.notebookCollectionId]
    );
  }
  updateThreadTagsCache(t.id, t.tags ?? []);
  cacheThreadSlug(t.id, t.slugSuffix);
  threadAgentCache.set(t.id, t.agentId);
  setThreadGroupId(t.id, t.groupId ?? null);
  const accessType = t.accessType ?? 'owner';
  if (threadAccessTypeCache.get(t.id) !== accessType) {
    threadAccessTypeCache.set(t.id, accessType);
    shareMetaChanged = true;
  }
  const teamShared = t.teamShared === true;
  if (threadTeamSharedCache.has(t.id) !== teamShared) {
    if (teamShared) threadTeamSharedCache.add(t.id);
    else threadTeamSharedCache.delete(t.id);
    shareMetaChanged = true;
  }
  const shared = t.shared === true;
  if (threadSharedCache.has(t.id) !== shared) {
    if (shared) threadSharedCache.add(t.id);
    else threadSharedCache.delete(t.id);
    shareMetaChanged = true;
  }
  const readOnly = t.readOnly === true;
  if (threadReadOnlyCache.has(t.id) !== readOnly) {
    if (readOnly) threadReadOnlyCache.add(t.id);
    else threadReadOnlyCache.delete(t.id);
    shareMetaChanged = true;
  }
  const temporary = t.temporary === true;
  if (temporaryThreadCache.has(t.id) !== temporary) {
    if (temporary) temporaryThreadCache.add(t.id);
    else temporaryThreadCache.delete(t.id);
    shareMetaChanged = true;
  }
  const hasSharepic = t.hasSharepic === true;
  if (sharepicThreadCache.has(t.id) !== hasSharepic) {
    if (hasSharepic) sharepicThreadCache.add(t.id);
    else sharepicThreadCache.delete(t.id);
    shareMetaChanged = true;
  }
  const briefingUnread = t.briefing?.unread === true;
  if (unreadBriefingCache.has(t.id) !== briefingUnread) {
    if (briefingUnread) unreadBriefingCache.add(t.id);
    else unreadBriefingCache.delete(t.id);
    shareMetaChanged = true;
  }
  return shareMetaChanged;
}

/** Threads fetched per page. The runtime scans its whole list on every composer
 *  state change, so what it holds is what typing costs (#5987). */
export const THREAD_LIST_PAGE_SIZE = 50;

export function createGrueneratorThreadListAdapter(
  apiClient: ChatApiClient,
  agentId: string,
  callbacks?: {
    onDelete?: (remoteId: string) => void;
    /** After the DELETE, only when the thread went to the Papierkorb (not for empty or doc chats). */
    onTrashed?: (remoteId: string, title: string | null) => void;
    getExternalThreads?: () => ExternalThreadEntry[];
    /**
     * Whether the draft with this local id is still the open thread. Its first
     * send creates the thread lazily, and the POST can come back after the user
     * has opened another one (#5719).
     */
    isMainThread?: (localId: string) => boolean;
  }
): RemoteThreadListAdapter {
  // Every thread the sidebar has loaded so far (all pages), by id.
  let loadedThreads = new Map<string, ApiThread>();
  // Whether an empty thread of this agent was already seen on an earlier page
  // of the current load: the newest one is kept, all older ones are stale.
  let keptEmptyThread = false;
  slugLookup = async (suffix) => {
    const threads = await apiClient.get<ApiThread[]>(
      `/api/chat-service/threads?slugSuffix=${encodeURIComponent(suffix)}`
    );
    const thread = threads.find((t) => t.slugSuffix === suffix);
    if (!thread) return null;
    if (populateThreadCaches(thread)) tagListeners.forEach((l) => l());
    return thread.id;
  };
  let pendingInit: Promise<{ remoteId: string; externalId: undefined }> | null = null;

  return {
    async list(params) {
      try {
        const firstPage = !params?.after;
        const query = new URLSearchParams({ limit: String(THREAD_LIST_PAGE_SIZE) });
        if (params?.after) query.set('before', params.after);
        const threads = await apiClient.get<ApiThread[]>(`/api/chat-service/threads?${query}`);
        if (firstPage) {
          loadedThreads = new Map();
          keptEmptyThread = false;
        }
        let pageThreads = threads;

        // Auto-cleanup: delete stale empty threads (keep newest one).
        // Never reap the active or a just-created thread: a brand-new thread is
        // legitimately empty (no lastMessage) while its first message is still
        // streaming. Deleting it mid-send makes the backend's canAccessThread()
        // fail → SSE `error: 'Thread not found'`. Protect the current thread and
        // anything touched within a short window (the live stream may still
        // reference an id even after currentThreadId advanced to a newer draft).
        const currentThreadId = useAgentStore.getState().currentThreadId;
        const RECENT_THREAD_MS = 60_000;
        const isProtected = (t: ApiThread) =>
          t.id === currentThreadId ||
          Date.now() - new Date(t.updatedAt).getTime() < RECENT_THREAD_MS;

        // The list arrives newest-first in pages, so the first empty thread seen
        // is the newest one overall; every later one is stale.
        const emptyThreads = threads
          .filter((t) => t.agentId === agentId && !t.lastMessage && t.status !== 'archived')
          .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
        if (emptyThreads.length > 0) {
          const rest = keptEmptyThread ? emptyThreads : emptyThreads.slice(1);
          keptEmptyThread = true;
          const stale = rest.filter((t) => !isProtected(t));
          // `onlyIfEmpty`: this list can predate the thread's first message,
          // so the server re-checks inside the DELETE and answers 409 for a
          // thread that has one (#5465).
          for (const t of stale) {
            apiClient
              .delete(`/api/chat-service/threads?threadId=${t.id}&onlyIfEmpty=true`)
              .catch(() => {});
          }
          const staleIds = new Set(stale.map((t) => t.id));
          pageThreads = threads.filter((t) => !staleIds.has(t.id));
        }
        for (const t of pageThreads) loadedThreads.set(t.id, t);

        // External (notebook) entries have no server cursor: they ride on the
        // first page only, or every page would list them again.
        const external = firstPage ? (callbacks?.getExternalThreads?.() ?? []) : [];

        // Populate thread type + notebook collection caches for ThreadListItem rendering
        let shareMetaChanged = false;
        for (const t of pageThreads) {
          if (populateThreadCaches(t)) shareMetaChanged = true;
        }
        // Badge/routing readers subscribe via subscribeThreadTags (same
        // listener set — one sidebar re-render channel, two caches).
        if (shareMetaChanged) tagListeners.forEach((l) => l());

        const apiEntries = pageThreads.map((t) => {
          const updatedAt = new Date(t.updatedAt).getTime();
          return {
            remoteId: t.id,
            status: (t.status === 'archived' ? 'archived' : 'regular') as 'regular' | 'archived',
            title: t.title ?? undefined,
            externalId: undefined as string | undefined,
            custom: { updatedAt } as Record<string, unknown>,
            _updatedAt: updatedAt,
          };
        });

        const externalEntries = external.map((e) => {
          const updatedAt = new Date(e.updatedAt).getTime();
          return {
            remoteId: e.remoteId,
            status: 'regular' as const,
            title: e.title,
            externalId: e.externalId,
            custom: { updatedAt } as Record<string, unknown>,
            _updatedAt: updatedAt,
          };
        });

        const all = [...apiEntries, ...externalEntries].sort((a, b) => b._updatedAt - a._updatedAt);

        lastListFetchFailed = false;
        // A full page means there may be more. An older server that ignores
        // `limit` answers with everything (more than a page): nothing follows.
        const last = threads[threads.length - 1];
        const nextCursor =
          threads.length === THREAD_LIST_PAGE_SIZE && last
            ? `${last.updatedAt}|${last.id}`
            : undefined;
        return {
          threads: all.map(({ _updatedAt, ...rest }) => rest),
          nextCursor,
        };
      } catch (error) {
        // Don't mask a dead session as an empty sidebar — let it propagate so
        // onUnauthorized's teardown wins. Keep the empty-list fallback for real
        // failures (offline, 5xx) so the sidebar degrades gracefully there.
        lastListFetchFailed = true;
        if (isUnauthorizedError(error)) throw error;
        console.warn('[ThreadList] Failed to fetch threads:', error);
        // An empty sidebar is indistinguishable from "you have no chats", so
        // say which one it is before falling back. During a backend restart
        // the restart notice already says so, and reloads the list afterwards.
        if (!isServerRestarting())
          notifyWarning(
            'Chatliste konnte nicht geladen werden',
            'Deine Chats sind nicht verloren — lade die Seite neu.'
          );
        return { threads: [] };
      }
    },

    async initialize(localId: string) {
      if (pendingInit) return pendingInit;
      pendingInit = (async (): Promise<{ remoteId: string; externalId: undefined }> => {
        // assistant-ui contracts initialize() to mint a NEW remoteId per local thread.
        // Returning an existing thread's id makes its `then:` reducer overwrite
        // threadIdMap[remoteId] = mappingId(localId), aliasing two threadIds entries
        // to the same threadData slot and rendering the same thread twice in the sidebar.
        // Called lazily by assistant-ui's run-start hook on the first message send
        // (history.load() no longer initializes drafts), so an abandoned draft
        // never creates a server-side thread.
        const state = useAgentStore.getState();
        const effectiveAgentId = state.selectedAgentId ?? agentId;
        const threadMode = state.threadMode;
        // A Projekt page hands the chat over with the Projekt it belongs to:
        // filed here, at creation, so the first turn already reads the Projekt.
        const pendingGroup = state.pendingGroup;
        if (pendingGroup) useAgentStore.getState().setPendingGroup(null);
        const groupId =
          pendingGroup && pendingGroup.expiresAt > Date.now() ? pendingGroup.id : null;
        const teamShared = !!groupId && pendingGroup?.teamShared === true;
        // A team chat is never temporary (the server refuses the pair).
        const temporary = state.temporaryDraft && !teamShared;
        const result = await apiClient.post<{
          id: string;
          slugSuffix?: string | null;
          temporary?: boolean;
        }>('/api/chat-service/threads', {
          agentId: effectiveAgentId,
          threadType: threadMode,
          ...(groupId ? { groupId } : {}),
          ...(teamShared ? { teamShared: true } : {}),
          ...(temporary ? { temporary: true } : {}),
        });
        if (result.temporary === true) {
          temporaryThreadCache.add(result.id);
          tagListeners.forEach((l) => l());
        }
        threadTypeCache.set(result.id, threadMode);
        threadAgentCache.set(result.id, effectiveAgentId);
        cacheThreadSlug(result.id, result.slugSuffix);
        if (groupId) setThreadGroupId(result.id, groupId);
        // Seed the share meta so the live-sync socket opens for the creator now,
        // not only after the next list() refresh.
        if (teamShared) {
          threadTeamSharedCache.add(result.id);
          tagListeners.forEach((l) => l());
        }
        // The store mirrors the OPEN thread. If the user has opened another one
        // while the POST was in flight, MainThreadSyncEffect already points the
        // store at it, and a mint now would re-point it at this thread (title,
        // regenerate rights) and wipe that thread's compaction state and
        // interpreter files (#5719). The run still lands here: assistant-ui
        // hands it this remoteId as `unstable_threadId` once initialize()
        // resolves. Returning to this thread later goes through
        // MainThreadSyncEffect like any other switch.
        if (callbacks?.isMainThread?.(localId) === false) {
          return { remoteId: result.id, externalId: undefined };
        }
        useComputerUseStore.getState().bindDraft(result.id);
        useAgentStore.getState().mintThreadFromDraft(result.id);
        // Der Produktionspfad der Rollen-Promotion: das Backend sendet
        // `thread_created` (und damit `onThreadCreated`) nur für Threads, die
        // es selbst anlegt — für die hier geminteten nie. Ohne diesen Aufruf
        // räumte die 404 der frischen Thread-Einstellungen die Standardrolle
        // beim ersten Senden wieder ab (siehe `promoteDraftRoleToThread`).
        useAgentStore.getState().promoteDraftRoleToThread(result.id, apiClient);
        return { remoteId: result.id, externalId: undefined };
      })().finally(() => {
        pendingInit = null;
      });
      return pendingInit;
    },

    async rename(remoteId: string, title: string) {
      if (isExternal(remoteId)) return;
      await apiClient.patch('/api/chat-service/threads', { threadId: remoteId, title });
    },

    async archive(remoteId: string) {
      if (isExternal(remoteId)) return;
      await apiClient.patch('/api/chat-service/threads', {
        threadId: remoteId,
        status: 'archived',
      });
    },

    async unarchive(remoteId: string) {
      if (isExternal(remoteId)) return;
      await apiClient.patch('/api/chat-service/threads', { threadId: remoteId, status: 'regular' });
    },

    async delete(remoteId: string) {
      if (isExternal(remoteId)) return;
      const title = loadedThreads.get(remoteId)?.title ?? null;
      forgetThreadCaches(remoteId);
      callbacks?.onDelete?.(remoteId);
      const res = await apiClient.delete<Partial<DeleteThreadResponse> | null>(
        `/api/chat-service/threads?threadId=${remoteId}`
      );
      if (res?.trashed === true) callbacks?.onTrashed?.(remoteId, title);
    },

    async fetch(remoteId: string) {
      if (isExternal(remoteId)) {
        const ext = callbacks?.getExternalThreads?.().find((e) => e.remoteId === remoteId);
        if (ext) {
          return {
            remoteId: ext.remoteId,
            status: 'regular' as const,
            title: ext.title,
            externalId: ext.externalId,
          };
        }
        throw new Error(`External thread ${remoteId} not found`);
      }

      // One-thread lookup: the thread may lie beyond the loaded pages (deep
      // link, notification, search hit). An older server ignores `threadId` and
      // answers with the whole list, which the find below still handles.
      const threads = await apiClient.get<ApiThread[]>(
        `/api/chat-service/threads?threadId=${encodeURIComponent(remoteId)}`
      );
      let changed = false;
      for (const t of threads) if (populateThreadCaches(t)) changed = true;
      if (changed) tagListeners.forEach((l) => l());
      const thread = threads.find((t) => t.id === remoteId);
      if (!thread) throw new Error(`Thread ${remoteId} not found`);
      loadedThreads.set(thread.id, thread);

      // Restore threadMode from the loaded thread's type
      const threadType = thread.threadType || 'chat';
      if (threadType === 'chat' || threadType === 'notebook' || threadType === 'search') {
        useAgentStore.getState().setThreadMode(threadType);
      }

      return {
        remoteId: thread.id,
        status: (thread.status === 'archived' ? 'archived' : 'regular') as 'regular' | 'archived',
        title: thread.title ?? undefined,
      };
    },

    async generateTitle(remoteId, messages) {
      if (isExternal(remoteId)) {
        return createAssistantStream((controller) => {
          const ext = callbacks?.getExternalThreads?.().find((e) => e.remoteId === remoteId);
          controller.appendText(ext?.title ?? 'Notebook');
        });
      }

      return createAssistantStream(async (controller) => {
        const localTitle = deriveLocalTitle(messages);

        // Both assistant-ui's built-in runEnd trigger (fires for lazily
        // initialized threads) and ThreadTitleEffect (kept for legacy
        // pre-created threads) may call this — run the side effects once.
        if (titleGeneratedFor.has(remoteId)) {
          if (localTitle) controller.appendText(localTitle);
          return;
        }
        titleGeneratedFor.add(remoteId);

        // A „Temporärer Chat" keeps its fixed title; the server generates none.
        if (temporaryThreadCache.has(remoteId)) {
          controller.appendText(TEMPORARY_CHAT_TITLE);
          return;
        }

        // Shown immediately so the sidebar is not blank while the request runs —
        // but deliberately NOT written to the database. Generated titles have
        // exactly one writer, the server; a PATCH from here was
        // indistinguishable from a manual rename and made the server's own
        // conditional writes lose (the placeholder overwrote a real title, and
        // the AI refinement was then locked out entirely). `rename()` still
        // PATCHes — that one really is the user speaking.
        if (localTitle) {
          controller.appendText(localTitle);
        }

        // Runs even without a local title — that is the whole point. A first
        // message consisting only of a pasted attachment carries no text part,
        // and bailing out before this line left the thread unnamed forever.
        try {
          const res = await apiClient.post<GenerateTitleResponse>(
            `/api/chat-service/threads/${remoteId}/generate-title`
          );
          if (!localTitle && res.title) {
            controller.appendText(res.title);
          }
        } catch (err) {
          console.error('[TitleGen] POST generate-title FAILED:', err);
        }
      });
    },
  };
}
