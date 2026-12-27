import { type OwnCalendar, type OwnCalendarCreate } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { toast } from '@gruenerator/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { failure, messageOf, SILENT } from '../useMeetings';

import { useToastAfterClose } from './useSubscriptions';

export const OWN_CALENDARS_KEY = ['own-calendars'];

/** The own calendars, without „Termine“, which everyone has. */
export function useOwnCalendars() {
  return useQuery({
    queryKey: OWN_CALENDARS_KEY,
    staleTime: 60_000,
    meta: SILENT,
    queryFn: async () => {
      const res = await getContractsClient().calendar.calendars.list();
      if (res.status !== 200) throw failure(res);
      return res.body.calendars;
    },
  });
}

/** Shows the change at once and then what the server has. */
function useListChange() {
  const queryClient = useQueryClient();
  return async (change: (calendars: OwnCalendar[]) => OwnCalendar[]) => {
    // A list on its way from before would undo it.
    await queryClient.cancelQueries({ queryKey: OWN_CALENDARS_KEY });
    queryClient.setQueryData<OwnCalendar[]>(
      OWN_CALENDARS_KEY,
      (current) => current && change(current)
    );
    void queryClient.invalidateQueries({ queryKey: OWN_CALENDARS_KEY });
  };
}

export function useCreateCalendar() {
  const change = useListChange();
  return useMutation({
    meta: SILENT,
    mutationFn: async (body: OwnCalendarCreate) => {
      const res = await getContractsClient().calendar.calendars.create({ body });
      if (res.status !== 201) throw failure(res);
      return res.body;
    },
    onSuccess: (created) => change((list) => [...list, created]),
    onError: useToastAfterClose(),
  });
}

export function useRenameCalendar(calendarId: string) {
  const change = useListChange();
  return useMutation({
    meta: SILENT,
    mutationFn: async (name: string) => {
      const res = await getContractsClient().calendar.calendars.rename({
        params: { calendarId },
        body: { name },
      });
      if (res.status !== 200) throw failure(res);
      return res.body;
    },
    onSuccess: (renamed) =>
      change((list) => list.map((other) => (other.id === renamed.id ? renamed : other))),
    onError: useToastAfterClose(),
  });
}

/** A colour applies at once; a refused one goes back with the next list. */
export function useColorCalendar() {
  const queryClient = useQueryClient();
  return useMutation({
    meta: SILENT,
    mutationFn: async ({ id, color }: { id: string; color: OwnCalendar['color'] }) => {
      const res = await getContractsClient().calendar.calendars.rename({
        params: { calendarId: id },
        body: { color },
      });
      if (res.status !== 200) throw failure(res);
    },
    onMutate: async ({ id, color }) => {
      await queryClient.cancelQueries({ queryKey: OWN_CALENDARS_KEY });
      queryClient.setQueryData<OwnCalendar[]>(OWN_CALENDARS_KEY, (list) =>
        list?.map((other) => (other.id === id ? { ...other, color } : other))
      );
    },
    onError: (error) => toast.error(messageOf(error)),
    onSettled: () => queryClient.invalidateQueries({ queryKey: OWN_CALENDARS_KEY }),
  });
}

export function useDeleteCalendar() {
  const change = useListChange();
  return useMutation({
    meta: SILENT,
    mutationFn: async (calendarId: string) => {
      const res = await getContractsClient().calendar.calendars.remove({
        params: { calendarId },
      });
      // Already gone is what the person wanted.
      if (res.status !== 200 && res.status !== 404) throw failure(res);
    },
    onSuccess: (_, id) => change((list) => list.filter((other) => other.id !== id)),
  });
}
