import { type CalendarEventCreate, type CalendarEventUpdate } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { invalidateAfterTrashChange } from '../../trash/invalidateAfterTrashChange';
import { showTrashUndoToast } from '../../trash/trashUndoToast';
import { failure, SILENT } from '../useMeetings';

import { useToastAfterClose } from './useSubscriptions';

/** Everything that lists appointments asks again: calendars, rows, widgets and the Papierkorb. */
export const refreshAppointments = (queryClient: QueryClient) =>
  invalidateAfterTrashChange(queryClient, 'calendar_event');

export function useAppointment(id: string | null) {
  return useQuery({
    enabled: id !== null,
    queryKey: ['calendar-event', id],
    // Others may change it, and the form compares with what it read.
    gcTime: 0,
    retry: false,
    meta: SILENT,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const res = await getContractsClient().calendar.events.get({ params: { eventId: id! } });
      if (res.status !== 200) throw failure(res);
      return res.body;
    },
  });
}

/** `onChanged`: the calendar on screen asks again; it outlives the dialog that saved. */
export function useSaveAppointment(onChanged: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    meta: SILENT,
    mutationFn: async (
      input: { id: null; body: CalendarEventCreate } | { id: string; body: CalendarEventUpdate }
    ) => {
      const events = getContractsClient().calendar.events;
      const res =
        input.id === null
          ? await events.create({ body: input.body })
          : await events.update({ params: { eventId: input.id }, body: input.body });
      if (res.status !== 200 && res.status !== 201) throw failure(res);
      return res.body;
    },
    onSuccess: () => {
      refreshAppointments(queryClient);
      onChanged();
    },
    onError: useToastAfterClose(),
  });
}

export function useRemoveAppointment(onChanged: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    meta: SILENT,
    mutationFn: async ({ id }: { id: string; title: string }) => {
      const res = await getContractsClient().calendar.events.remove({ params: { eventId: id } });
      if (res.status !== 200) throw failure(res);
    },
    onSuccess: (_, { id, title }) => {
      refreshAppointments(queryClient);
      onChanged();
      showTrashUndoToast(
        queryClient,
        { kind: 'calendar_event', id, title },
        { onRestored: onChanged }
      );
    },
    onError: useToastAfterClose(),
  });
}
