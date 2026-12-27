import { type EventDropInfo, type EventResizeDoneInfo } from '@fullcalendar/react';
import {
  type CalendarEntry,
  type CalendarEvent,
  type CalendarEventCreate,
  type CalendarEventUpdate,
} from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { toast } from '@gruenerator/ui';
import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { invalidateAfterTrashChange } from '../../trash/invalidateAfterTrashChange';
import { showTrashUndoToast } from '../../trash/trashUndoToast';
import { failure, messageOf, SILENT } from '../useMeetings';

import { changeOf, type EventChange, movedWhen } from './eventTimes';
import { useToastAfterClose } from './useSubscriptions';

/** Everything that lists appointments asks again: calendars, rows, widgets and the Papierkorb. */
export const refreshAppointments = (queryClient: QueryClient) =>
  invalidateAfterTrashChange(queryClient, 'calendar_event');

export const APPOINTMENT_KEY = 'calendar-event';

export function useAppointment(id: string | null) {
  return useQuery({
    enabled: id !== null,
    queryKey: [APPOINTMENT_KEY, id],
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

/**
 * `onChanged`: the calendar on screen shows the change and asks again; it outlives the
 * dialog that saved.
 */
export function useSaveAppointment(onChanged: (change: EventChange) => void) {
  const queryClient = useQueryClient();
  return useMutation({
    meta: SILENT,
    mutationFn: async (
      input: { id: null; body: CalendarEventCreate } | { id: string; body: CalendarEventUpdate }
    ) => {
      const events = getContractsClient().calendar.events;
      if (input.id === null) {
        const res = await events.create({ body: input.body });
        if (res.status !== 201) throw failure(res);
        return res.body;
      }
      const res = await events.update({ params: { eventId: input.id }, body: input.body });
      if (res.status !== 200) throw failure(res);
      return res.body;
    },
    onSuccess: (saved) => {
      refreshAppointments(queryClient);
      onChanged(changeOf(saved));
    },
    onError: useToastAfterClose(),
  });
}

export function useRemoveAppointment(onChanged: (change: EventChange) => void) {
  const queryClient = useQueryClient();
  return useMutation({
    meta: SILENT,
    mutationFn: async ({ id }: CalendarEvent) => {
      const res = await getContractsClient().calendar.events.remove({ params: { eventId: id } });
      if (res.status !== 200) throw failure(res);
    },
    onSuccess: (_, deleted) => {
      const { id, title } = deleted;
      refreshAppointments(queryClient);
      onChanged({ id, entry: null, groupId: null });
      showTrashUndoToast(
        queryClient,
        { kind: 'calendar_event', id, title },
        { onRestored: () => onChanged(changeOf(deleted)) }
      );
    },
    onError: useToastAfterClose(),
  });
}

/**
 * `eventDrop` and `eventResize`: saves the new times only. A refused one goes back, and one
 * that is still being saved is not moved again.
 */
export function useMoveAppointment(onChanged: () => void) {
  const queryClient = useQueryClient();
  const [saving] = useState(() => new Set<string>());
  const { mutateAsync } = useMutation({
    meta: SILENT,
    mutationFn: async ({ id, body }: { id: string; body: CalendarEventUpdate }) => {
      const res = await getContractsClient().calendar.events.update({
        params: { eventId: id },
        body,
      });
      if (res.status !== 200) throw failure(res);
    },
    // After a refusal too: the appointment may be gone, or no longer the person's to change.
    onSettled: () => {
      refreshAppointments(queryClient);
      onChanged();
    },
  });
  return async (info: EventDropInfo | EventResizeDoneInfo) => {
    const { event, revert } = info;
    const entry = event.extendedProps.entry as CalendarEntry;
    const id = entry.id.slice('event:'.length);
    if (saving.has(id)) {
      revert();
      toast.error('Der Termin wird noch gespeichert. Versuch es gleich noch einmal.');
      return;
    }
    saving.add(id);
    try {
      await mutateAsync({ id, body: { when: movedWhen(event, entry, 'endDelta' in info) } });
    } catch (error) {
      revert();
      toast.error(messageOf(error));
    } finally {
      saving.delete(id);
    }
  };
}
