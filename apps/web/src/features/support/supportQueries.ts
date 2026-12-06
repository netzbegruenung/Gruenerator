import {
  type AdminSupportChatResponse,
  type SupportMessage,
  type SupportSendBody,
} from '@gruenerator/contracts';
import { ApiError, getContractsClient } from '@gruenerator/shared/api';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

/** All support queries live under this key; the notification stream invalidates it. */
export const SUPPORT_QUERY_KEY = ['support'] as const;
const OWN_KEY = [...SUPPORT_QUERY_KEY, 'own'] as const;
const UNREAD_KEY = [...SUPPORT_QUERY_KEY, 'unread'] as const;
const ADMIN_LIST_KEY = [...SUPPORT_QUERY_KEY, 'admin', 'list'] as const;
const ADMIN_STATS_KEY = [...SUPPORT_QUERY_KEY, 'admin', 'stats'] as const;
const adminChatKey = (id: string) => [...SUPPORT_QUERY_KEY, 'admin', 'chat', id] as const;
/** Reading a chat marks its notifications read on the server; the bell must follow. */
const NOTIFICATIONS_KEY = ['notifications'] as const;

/**
 * Fallback while a chat is on screen: the notification stream (SSE) already
 * invalidates on every support notification, but it is off in the desktop shell
 * and a burst only notifies once.
 */
const OPEN_CHAT_POLL_MS = 15_000;

function fail(status: number, what: string): never {
  throw new ApiError(status, `${what} (HTTP ${status})`);
}

// ── Person side ─────────────────────────────────────────────────────────────

export function useOwnSupportChat(open: boolean) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: OWN_KEY,
    enabled: open,
    refetchInterval: open ? OPEN_CHAT_POLL_MS : false,
    queryFn: async () => {
      const res = await getContractsClient().support.messages();
      if (res.status !== 200) fail(res.status, 'Support-Chat konnte nicht geladen werden');
      // Reading the chat marks every reply and its notification as read on the server.
      queryClient.setQueryData(UNREAD_KEY, 0);
      void queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_KEY });
      return res.body.messages;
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

export function useSendSupportMessage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: SupportSendBody) => {
      const res = await getContractsClient().support.send({ body });
      if (res.status !== 200) fail(res.status, 'Nachricht konnte nicht gesendet werden');
      return res.body.message;
    },
    onSuccess: (message) => {
      queryClient.setQueryData<SupportMessage[]>(OWN_KEY, (prev) => [...(prev ?? []), message]);
    },
  });
}

// ── Admin side ──────────────────────────────────────────────────────────────

export function useAdminSupportChats() {
  return useQuery({
    queryKey: ADMIN_LIST_KEY,
    staleTime: 30_000,
    refetchInterval: OPEN_CHAT_POLL_MS,
    queryFn: async () => {
      const res = await getContractsClient().adminSupport.list();
      if (res.status !== 200) fail(res.status, 'Support-Chats konnten nicht geladen werden');
      return res.body.chats;
    },
  });
}

export function useAdminSupportStats() {
  return useQuery({
    queryKey: ADMIN_STATS_KEY,
    staleTime: 30_000,
    queryFn: async () => {
      const res = await getContractsClient().adminSupport.stats();
      if (res.status !== 200) fail(res.status, 'Support-Chats konnten nicht gezählt werden');
      return res.body.unanswered;
    },
  });
}

export function useAdminSupportChat(chatId: string | null) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: adminChatKey(chatId ?? ''),
    enabled: chatId !== null,
    refetchInterval: OPEN_CHAT_POLL_MS,
    queryFn: async () => {
      const res = await getContractsClient().adminSupport.chat({ params: { id: chatId ?? '' } });
      if (res.status !== 200) fail(res.status, 'Support-Chat konnte nicht geladen werden');
      // Opening marks the chat and its notifications read: list dot, badge and bell follow.
      void queryClient.invalidateQueries({ queryKey: ADMIN_LIST_KEY });
      void queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_KEY });
      return res.body;
    },
  });
}

export function useAdminSupportReply(chatId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (message: string) => {
      const res = await getContractsClient().adminSupport.reply({
        params: { id: chatId },
        body: { message },
      });
      if (res.status !== 200) fail(res.status, 'Antwort konnte nicht gesendet werden');
      return res.body.message;
    },
    onSuccess: (message) => {
      queryClient.setQueryData<AdminSupportChatResponse>(adminChatKey(chatId), (prev) =>
        prev ? { ...prev, messages: [...prev.messages, message] } : prev
      );
      void queryClient.invalidateQueries({ queryKey: ADMIN_LIST_KEY });
      void queryClient.invalidateQueries({ queryKey: ADMIN_STATS_KEY });
    },
  });
}

/** A screenshot, fetched only when someone opens it. */
export async function fetchSupportAttachment(side: 'user' | 'admin', id: string): Promise<string> {
  const client = getContractsClient();
  const res =
    side === 'admin'
      ? await client.adminSupport.attachment({ params: { id } })
      : await client.support.attachment({ params: { id } });
  if (res.status !== 200) fail(res.status, 'Screenshot konnte nicht geladen werden');
  return res.body.dataUrl;
}
