import {
  type ExportMeetingBody,
  type Meeting,
  type MeetingListItem,
  type MeetingShareKind,
  type ProtokollTyp,
} from '@gruenerator/contracts';
import { ApiError, getContractsClient, getGlobalApiClient } from '@gruenerator/shared/api';
import { slugifyName } from '@gruenerator/shared/utils';
import { toast } from '@gruenerator/ui';
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';

import { downloadBlob } from '../../utils/downloadFile';

import { discardLocalCopy } from './recorder/localRecordings';

/** Also the key `invalidateAfterTrashChange` uses. */
export const MEETINGS_KEY = ['meetings'] as const;
const listKey = (search: string) => [...MEETINGS_KEY, 'list', search] as const;
const meetingKey = (ref: string) => [...MEETINGS_KEY, 'one', ref] as const;

const POLL_MS = 5000;
/** Whoever calls these says what went wrong; App.tsx would say it a second time. */
export const SILENT = { silent: true };

/** The server's sentence where it has one. */
export function failure(res: { status: number; body: unknown }): ApiError {
  const message = (res.body as { error?: unknown } | null)?.error;
  return new ApiError(
    res.status,
    typeof message === 'string' ? message : 'Das hat nicht geklappt. Bitte versuch es noch einmal.'
  );
}

export const messageOf = (error: unknown): string =>
  error instanceof ApiError
    ? error.message
    : 'Der Server ist gerade nicht erreichbar. Bitte versuch es noch einmal.';

export const refreshMeetings = (queryClient: QueryClient) =>
  queryClient.invalidateQueries({ queryKey: MEETINGS_KEY });

export const isProcessing = ({ status }: Pick<MeetingListItem, 'status'>): boolean =>
  status === 'transcribing' || status === 'analyzing';

export function useMeetings(search: string, enabled = true) {
  return useQuery({
    enabled,
    queryKey: listKey(search),
    // Others share and unshare meanwhile.
    staleTime: 0,
    queryFn: async () => {
      const res = await getContractsClient().meetings.list({
        query: search ? { suche: search } : {},
      });
      if (res.status !== 200) throw failure(res);
      return res.body.meetings;
    },
    placeholderData: keepPreviousData,
    refetchInterval: ({ state }) => (state.data?.some(isProcessing) ? POLL_MS : false),
  });
}

export function useMeeting(ref: string) {
  return useQuery({
    queryKey: meetingKey(ref),
    staleTime: 0,
    queryFn: async (): Promise<Meeting> => {
      const res = await getContractsClient().meetings.get({ params: { ref } });
      if (res.status !== 200) throw failure(res);
      return res.body;
    },
    retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 2,
    // „Not ready“ turns into the page by itself.
    refetchInterval: ({ state }) =>
      state.error instanceof ApiError && state.error.status === 409 ? POLL_MS : false,
  });
}

/** What the page of the meeting shows until it has asked again. */
export const dropMeeting = (queryClient: QueryClient, meeting: Meeting): void => {
  queryClient.removeQueries({ queryKey: meetingKey(meeting.slugSuffix) });
};

export const keepMeeting = (queryClient: QueryClient, meeting: Meeting): void => {
  queryClient.setQueryData(meetingKey(meeting.slugSuffix), meeting);
};

export function useRenameMeeting(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    meta: SILENT,
    mutationFn: async (title: string) => {
      const res = await getContractsClient().meetings.rename({ params: { id }, body: { title } });
      if (res.status !== 200) throw failure(res);
    },
    onSuccess: () => refreshMeetings(queryClient),
  });
}

export function useRemoveMeeting() {
  const queryClient = useQueryClient();
  return useMutation({
    meta: SILENT,
    mutationFn: async ({
      id,
      recordingId,
      source,
    }: Pick<MeetingListItem, 'id' | 'recordingId' | 'source'>) => {
      const res = await getContractsClient().meetings.remove({ params: { id } });
      // Already gone is what the person wanted.
      if (res.status !== 200 && res.status !== 404) throw failure(res);
      if (recordingId) await discardLocalCopy(source, recordingId).catch(console.error);
    },
    // Not awaited: its page leaves first, before it would ask for itself again.
    onSuccess: () => {
      void refreshMeetings(queryClient);
    },
  });
}

export function useRetryEvaluation() {
  const queryClient = useQueryClient();
  return useMutation({
    meta: SILENT,
    mutationFn: async (id: string) => {
      const res = await getContractsClient().meetings.retry({ params: { id } });
      if (res.status !== 202) throw failure(res);
    },
    onSettled: () => refreshMeetings(queryClient),
  });
}

export function useMeetingShares(id: string) {
  const queryClient = useQueryClient();
  const queryKey = [...MEETINGS_KEY, 'shares', id] as const;
  const shares = useQuery({
    queryKey,
    queryFn: async () => {
      const res = await getContractsClient().meetings.listShares({ params: { id } });
      if (res.status !== 200) throw failure(res);
      return res.body;
    },
  });
  const change = useMutation({
    meta: SILENT,
    mutationFn: async (to: { kind: MeetingShareKind; targetId: string; isShared: boolean }) => {
      const { meetings } = getContractsClient();
      const { kind, targetId } = to;
      const res = to.isShared
        ? await meetings.addShare({ params: { id }, body: { kind, targetId } })
        : await meetings.removeShare({ params: { id, kind, targetId } });
      if (res.status !== 200) throw failure(res);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  });
  return { shares, change };
}

export function useCreateProtokoll(id: string) {
  return useMutation({
    meta: SILENT,
    mutationFn: async (protokollTyp: ProtokollTyp) => {
      const res = await getContractsClient().meetings.protokoll({
        params: { id },
        body: { protokollTyp },
      });
      if (res.status !== 200) throw failure(res);
      return res.body.documentId;
    },
  });
}

export function useDownloadPdf({ id, title }: Pick<Meeting, 'id' | 'title'>) {
  return useMutation({
    meta: SILENT,
    mutationFn: async () => {
      const { data } = await getGlobalApiClient().get<Blob>(`/meetings/${id}/pdf`, {
        responseType: 'blob',
      });
      await downloadBlob(data, `${slugifyName(title, 'meeting')}.pdf`);
    },
    // The server's sentence arrives as a blob here.
    onError: () =>
      toast.error('Das PDF konnte nicht erstellt werden. Bitte versuch es noch einmal.'),
  });
}

export function useExportBoards(id: string) {
  return useQuery({
    queryKey: [...MEETINGS_KEY, 'boards', id],
    staleTime: 0,
    queryFn: async () => {
      const res = await getContractsClient().meetings.boards({ params: { id } });
      if (res.status !== 200) throw failure(res);
      return res.body.boards;
    },
  });
}

/** `isExported: false`: these tasks went to `boardTitle` before, so the person is asked. */
export function useExportTasks(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    meta: SILENT,
    mutationFn: async (body: ExportMeetingBody) => {
      const res = await getContractsClient().meetings.export({ params: { id }, body });
      if (res.status === 409) return { isExported: false, boardTitle: res.body.boardTitle };
      if (res.status !== 200) throw failure(res);
      return { isExported: true, boardTitle: res.body.boardTitle };
    },
    onSuccess: ({ isExported }) => {
      if (isExported) void refreshMeetings(queryClient);
    },
  });
}

export function useMeetingChatHistory(id: string) {
  return useQuery({
    queryKey: ['meeting-chat', id],
    // The chat reads it once, when it opens: never an older copy from the cache.
    staleTime: Infinity,
    gcTime: 0,
    queryFn: async () => {
      const res = await getContractsClient().meetings.chatHistory({ params: { id } });
      if (res.status !== 200) throw failure(res);
      return res.body.messages;
    },
  });
}
