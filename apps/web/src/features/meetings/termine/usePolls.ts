import {
  type AnswerSchedulePollBody,
  type CreateSchedulePollBody,
  type SchedulePoll,
  type UpdateSchedulePollBody,
} from '@gruenerator/contracts';
import { ApiError, getContractsClient } from '@gruenerator/shared/api';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { failure, SILENT } from '../useMeetings';

/** Also the key `invalidateAfterTrashChange` uses. */
const POLLS_KEY = ['schedule-polls'] as const;
const pollKey = (token: string) => [...POLLS_KEY, 'one', token] as const;

export function usePolls(enabled: boolean) {
  return useQuery({
    enabled,
    queryKey: [...POLLS_KEY, 'list'],
    staleTime: 0,
    queryFn: async () => {
      const res = await getContractsClient().schedulePolls.list();
      if (res.status !== 200) throw failure(res);
      return res.body.polls;
    },
  });
}

export function usePoll(token: string) {
  return useQuery({
    queryKey: pollKey(token),
    staleTime: 0,
    queryFn: async (): Promise<SchedulePoll> => {
      const res = await getContractsClient().publicSchedulePolls.get({ params: { token } });
      if (res.status !== 200) throw failure(res);
      return res.body;
    },
    retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 2,
  });
}

/** How the dates fit the own calendars. It only hints, so a failure is not retried. */
export function useCalendarMatch(token: string, enabled: boolean) {
  return useQuery({
    enabled,
    queryKey: [...POLLS_KEY, 'match', token],
    meta: SILENT,
    // Every read asks Google and Outlook.
    staleTime: 60_000,
    retry: false,
    queryFn: async () => {
      const res = await getContractsClient().schedulePolls.match({ params: { token } });
      if (res.status !== 200) throw failure(res);
      return res.body;
    },
  });
}

export function useCreatePoll() {
  const queryClient = useQueryClient();
  return useMutation({
    meta: SILENT,
    mutationFn: async (body: CreateSchedulePollBody) => {
      const res = await getContractsClient().schedulePolls.create({ body });
      if (res.status !== 201) throw failure(res);
      return res.body;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: POLLS_KEY }),
  });
}

/** `null` withdraws the answer. */
export function useAnswerPoll(token: string) {
  const queryClient = useQueryClient();
  return useMutation({
    meta: SILENT,
    mutationFn: async (body: AnswerSchedulePollBody | null) => {
      const { publicSchedulePolls } = getContractsClient();
      const params = { token };
      const res = body
        ? await publicSchedulePolls.answer({ params, body })
        : await publicSchedulePolls.removeAnswer({ params });
      if (res.status !== 200) throw failure(res);
      return res.body;
    },
    onSuccess: (poll) => queryClient.setQueryData(pollKey(token), poll),
    // Closed, decided or changed meanwhile: show how it is now.
    onError: () => queryClient.invalidateQueries({ queryKey: pollKey(token) }),
  });
}

export type PollChange =
  | { kind: 'update'; body: UpdateSchedulePollBody }
  | { kind: 'decide'; optionId: string | null }
  | { kind: 'removeAnswer'; answerId: string }
  | { kind: 'remove' };

/** Everything only the owner may do. */
export function useChangePoll(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    meta: SILENT,
    mutationFn: async (change: PollChange) => {
      const { schedulePolls } = getContractsClient();
      const params = { id };
      const run = () => {
        switch (change.kind) {
          case 'update':
            return schedulePolls.update({ params, body: change.body });
          case 'decide':
            return schedulePolls.decide({ params, body: { optionId: change.optionId } });
          case 'removeAnswer':
            return schedulePolls.removeAnswer({ params: { id, answerId: change.answerId } });
          case 'remove':
            return schedulePolls.remove({ params });
        }
      };
      const res = await run();
      if (res.status !== 200) throw failure(res);
    },
    // Not awaited after removing: its page leaves first.
    onSuccess: (_, change) => {
      const refreshed = queryClient.invalidateQueries({ queryKey: POLLS_KEY });
      return change.kind === 'remove' ? undefined : refreshed;
    },
    // Refused because something changed meanwhile: show how it is now.
    onError: () => queryClient.invalidateQueries({ queryKey: POLLS_KEY }),
  });
}
