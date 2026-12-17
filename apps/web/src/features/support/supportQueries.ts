import {
  type AdminSupportThreadResponse,
  type SupportGithubIssue,
  type SupportIssueCreateBody,
  type SupportIssueDraft,
  type SupportSendBody,
  type SupportThreadResponse,
  type SupportThreadStatus,
} from '@gruenerator/contracts';
import { ApiError, getContractsClient } from '@gruenerator/shared/api';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

/** All support queries live under this key; the notification stream invalidates it. */
export const SUPPORT_QUERY_KEY = ['support'] as const;
const OWN_LIST_KEY = [...SUPPORT_QUERY_KEY, 'own', 'list'] as const;
const ownThreadKey = (id: string) => [...SUPPORT_QUERY_KEY, 'own', 'thread', id] as const;
const UNREAD_KEY = [...SUPPORT_QUERY_KEY, 'unread'] as const;
const ADMIN_KEY = [...SUPPORT_QUERY_KEY, 'admin'] as const;
const adminListKey = (status: SupportThreadStatus) => [...ADMIN_KEY, 'list', status] as const;
const ADMIN_STATS_KEY = [...ADMIN_KEY, 'stats'] as const;
const adminThreadKey = (id: string) => [...ADMIN_KEY, 'thread', id] as const;
/** Reading a thread marks its notifications read on the server; the bell must follow. */
const NOTIFICATIONS_KEY = ['notifications'] as const;

/**
 * Fallback while a thread is on screen: the notification stream (SSE) already
 * invalidates on every support notification, but it is off in the desktop shell
 * and a burst only notifies once.
 */
const OPEN_THREAD_POLL_MS = 15_000;

function fail(status: number, what: string): never {
  throw new ApiError(status, `${what} (HTTP ${status})`);
}

// ── Person side ─────────────────────────────────────────────────────────────

export function useOwnSupportThreads(open: boolean) {
  return useQuery({
    queryKey: OWN_LIST_KEY,
    enabled: open,
    refetchInterval: open ? OPEN_THREAD_POLL_MS : false,
    queryFn: async () => {
      const res = await getContractsClient().support.threads();
      if (res.status !== 200) fail(res.status, 'Anliegen konnten nicht geladen werden');
      return res.body.threads;
    },
  });
}

export function useOwnSupportThread(threadId: string | null) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: ownThreadKey(threadId ?? ''),
    enabled: threadId !== null,
    refetchInterval: OPEN_THREAD_POLL_MS,
    queryFn: async () => {
      const res = await getContractsClient().support.thread({ params: { id: threadId ?? '' } });
      if (res.status !== 200) fail(res.status, 'Anliegen konnte nicht geladen werden');
      // Opening marks the replies and their notification read: list dot, badge and bell follow.
      void queryClient.invalidateQueries({ queryKey: OWN_LIST_KEY });
      void queryClient.invalidateQueries({ queryKey: UNREAD_KEY });
      void queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_KEY });
      return res.body;
    },
  });
}

export function useSupportUnread(enabled: boolean) {
  return useQuery({
    queryKey: UNREAD_KEY,
    enabled,
    staleTime: 60_000,
    queryFn: async () => {
      const res = await getContractsClient().support.unread();
      if (res.status !== 200) fail(res.status, 'Ungelesene Antworten nicht abrufbar');
      return res.body.unread;
    },
  });
}

export function useCreateSupportThread() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: SupportSendBody) => {
      const res = await getContractsClient().support.create({ body });
      // 400 carries a sentence meant for the person (e.g. a rejected screenshot).
      if (res.status === 400) throw new ApiError(400, res.body.message);
      if (res.status !== 200) fail(res.status, 'Nachricht konnte nicht gesendet werden');
      return res.body;
    },
    onSuccess: ({ thread, message }) => {
      queryClient.setQueryData<SupportThreadResponse>(ownThreadKey(thread.id), {
        thread,
        messages: [message],
      });
      void queryClient.invalidateQueries({ queryKey: OWN_LIST_KEY });
    },
  });
}

export function useSendSupportMessage(threadId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: SupportSendBody) => {
      const res = await getContractsClient().support.send({ params: { id: threadId }, body });
      // 400 carries a sentence meant for the person (e.g. a rejected screenshot).
      if (res.status === 400) throw new ApiError(400, res.body.message);
      if (res.status !== 200) fail(res.status, 'Nachricht konnte nicht gesendet werden');
      return res.body.message;
    },
    onSuccess: (message) => {
      queryClient.setQueryData<SupportThreadResponse>(ownThreadKey(threadId), (prev) =>
        prev
          ? { thread: { ...prev.thread, status: 'open' }, messages: [...prev.messages, message] }
          : prev
      );
      void queryClient.invalidateQueries({ queryKey: OWN_LIST_KEY });
    },
  });
}

export function useSetOwnThreadStatus(threadId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (status: SupportThreadStatus) => {
      const res = await getContractsClient().support.setStatus({
        params: { id: threadId },
        body: { status },
      });
      if (res.status !== 200) fail(res.status, 'Status konnte nicht geändert werden');
      return res.body.thread;
    },
    onSuccess: (thread) => {
      queryClient.setQueryData<SupportThreadResponse>(ownThreadKey(threadId), (prev) =>
        prev ? { ...prev, thread } : prev
      );
      void queryClient.invalidateQueries({ queryKey: OWN_LIST_KEY });
    },
  });
}

// ── Admin side ──────────────────────────────────────────────────────────────

export function useAdminSupportThreads(status: SupportThreadStatus) {
  return useQuery({
    queryKey: adminListKey(status),
    staleTime: 30_000,
    refetchInterval: OPEN_THREAD_POLL_MS,
    queryFn: async () => {
      const res = await getContractsClient().adminSupport.list({ query: { status } });
      if (res.status !== 200) fail(res.status, 'Anliegen konnten nicht geladen werden');
      return res.body.threads;
    },
  });
}

export function useAdminSupportStats() {
  return useQuery({
    queryKey: ADMIN_STATS_KEY,
    staleTime: 30_000,
    queryFn: async () => {
      const res = await getContractsClient().adminSupport.stats();
      if (res.status !== 200) fail(res.status, 'Anliegen konnten nicht gezählt werden');
      return res.body.unanswered;
    },
  });
}

export function useAdminSupportThread(threadId: string | null) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: adminThreadKey(threadId ?? ''),
    enabled: threadId !== null,
    refetchInterval: OPEN_THREAD_POLL_MS,
    queryFn: async () => {
      const res = await getContractsClient().adminSupport.thread({
        params: { id: threadId ?? '' },
      });
      if (res.status !== 200) fail(res.status, 'Anliegen konnte nicht geladen werden');
      // Opening marks the thread and its notifications read: list dot, badge and bell follow.
      void queryClient.invalidateQueries({ queryKey: [...ADMIN_KEY, 'list'] });
      void queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_KEY });
      return res.body;
    },
  });
}

/** After a reply or a status change: lists, counter and the thread itself. */
function refreshAdmin(
  queryClient: ReturnType<typeof useQueryClient>,
  threadId: string,
  update: (prev: AdminSupportThreadResponse) => AdminSupportThreadResponse
) {
  queryClient.setQueryData<AdminSupportThreadResponse>(adminThreadKey(threadId), (prev) =>
    prev ? update(prev) : prev
  );
  void queryClient.invalidateQueries({ queryKey: [...ADMIN_KEY, 'list'] });
  void queryClient.invalidateQueries({ queryKey: ADMIN_STATS_KEY });
}

export function useAdminSupportReply(threadId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (message: string) => {
      const res = await getContractsClient().adminSupport.reply({
        params: { id: threadId },
        body: { message },
      });
      if (res.status !== 200) fail(res.status, 'Antwort konnte nicht gesendet werden');
      return res.body.message;
    },
    onSuccess: (message) =>
      refreshAdmin(queryClient, threadId, (prev) => ({
        ...prev,
        thread: { ...prev.thread, status: 'open', unanswered: false },
        messages: [...prev.messages, message],
      })),
  });
}

export function useAdminSetThreadStatus(threadId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (status: SupportThreadStatus) => {
      const res = await getContractsClient().adminSupport.setStatus({
        params: { id: threadId },
        body: { status },
      });
      if (res.status !== 200) fail(res.status, 'Status konnte nicht geändert werden');
      return res.body.thread;
    },
    onSuccess: (thread) => refreshAdmin(queryClient, threadId, (prev) => ({ ...prev, thread })),
  });
}

/** The server's own sentence, so the dialog shows why (409, 502, 503) rather than a status code. */
function messageOf(body: unknown, fallback: string): string {
  if (body && typeof body === 'object' && 'message' in body && typeof body.message === 'string') {
    return body.message;
  }
  return fallback;
}

export function useAdminIssueDraft(threadId: string) {
  return useMutation({
    mutationFn: async (): Promise<SupportIssueDraft> => {
      const res = await getContractsClient().adminSupport.issueDraft({
        params: { id: threadId },
      });
      if (res.status !== 200) {
        throw new Error(messageOf(res.body, 'Der Entwurf konnte nicht erstellt werden.'));
      }
      return res.body;
    },
  });
}

export function useAdminCreateIssue(threadId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: SupportIssueCreateBody): Promise<SupportGithubIssue> => {
      const res = await getContractsClient().adminSupport.createIssue({
        params: { id: threadId },
        body,
      });
      if (res.status !== 200) {
        throw new Error(messageOf(res.body, 'Das Issue konnte nicht angelegt werden.'));
      }
      return res.body;
    },
    onSuccess: (githubIssue) =>
      refreshAdmin(queryClient, threadId, (prev) => ({
        ...prev,
        thread: { ...prev.thread, githubIssue },
      })),
  });
}

/**
 * A screenshot as data URL, fetched only when shown. Own key outside
 * `['support']`: the notification stream invalidates that prefix on every
 * support event, and an image never changes.
 */
export function useSupportAttachment(side: 'user' | 'admin', id: string) {
  return useQuery({
    queryKey: ['support-attachment', side, id],
    staleTime: Infinity,
    gcTime: 30 * 60_000,
    queryFn: () => fetchSupportAttachment(side, id),
  });
}

async function fetchSupportAttachment(side: 'user' | 'admin', id: string): Promise<string> {
  const client = getContractsClient();
  const res =
    side === 'admin'
      ? await client.adminSupport.attachment({ params: { id } })
      : await client.support.attachment({ params: { id } });
  if (res.status !== 200) fail(res.status, 'Screenshot konnte nicht geladen werden');
  return res.body.dataUrl;
}
