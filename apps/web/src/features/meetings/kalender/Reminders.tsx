import {
  type CalendarEvent,
  type CalendarReminder,
  calendarReminderSchema,
} from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { Dialog, DialogFrame } from '@gruenerator/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { plainButton, primaryButton } from '../components/buttons';
import { ErrorText } from '../components/ErrorText';
import { textField } from '../components/fields';
import { failure, messageOf, SILENT } from '../useMeetings';

import { APPOINTMENT_KEY } from './useAppointments';

const SETTINGS_KEY = ['calendar-settings'];

const LEAD_TEXT: Record<CalendarReminder, string> = {
  '10m': '10 Minuten vorher',
  '30m': '30 Minuten vorher',
  '1h': '1 Stunde vorher',
  '1d': '1 Tag vorher',
};

export function useCalendarSettings() {
  return useQuery({
    queryKey: SETTINGS_KEY,
    meta: SILENT,
    queryFn: async () => {
      const res = await getContractsClient().calendar.settings.get();
      if (res.status !== 200) throw failure(res);
      return res.body;
    },
  });
}

/** `undefined`: not chosen yet, and what the person set as their default is not known. */
export function ReminderSelect({
  label = 'Erinnerung',
  value,
  allDay = false,
  hint,
  onChange,
}: {
  label?: string;
  value: CalendarReminder | null | undefined;
  allDay?: boolean;
  hint?: string;
  onChange: (value: CalendarReminder | null) => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label className="flex flex-col gap-1">
        {label}
        <select
          value={value === undefined ? 'default' : (value ?? '')}
          onChange={(e) =>
            onChange(calendarReminderSchema.nullable().parse(e.target.value || null))
          }
          className={textField}
        >
          {value === undefined && (
            <option value="default" disabled>
              Wie voreingestellt
            </option>
          )}
          <option value="">Keine</option>
          {allDay ? (
            // Whatever the lead: a whole day has no time to count back from.
            <option value={value ?? '1d'}>Am Vortag um 18 Uhr</option>
          ) : (
            calendarReminderSchema.options.map((lead) => (
              <option key={lead} value={lead}>
                {LEAD_TEXT[lead]}
              </option>
            ))
          )}
        </select>
      </label>
      {hint && <p className="m-0 text-sm text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** For who may read an appointment but not change it: saved as soon as it is chosen. */
export function OwnReminder({ event }: { event: CalendarEvent }) {
  const queryClient = useQueryClient();
  const save = useMutation({
    meta: SILENT,
    mutationFn: async (reminder: CalendarReminder | null) => {
      const res = await getContractsClient().calendar.events.setReminder({
        params: { eventId: event.id },
        body: { reminder },
      });
      if (res.status !== 200) throw failure(res);
      return res.body;
    },
    onSuccess: (saved) => queryClient.setQueryData([APPOINTMENT_KEY, event.id], saved),
  });
  return (
    <>
      <ReminderSelect
        value={save.isPending ? save.variables : event.reminder}
        allDay={event.allDay}
        hint="Nur du wirst erinnert."
        onChange={(reminder) => save.mutate(reminder)}
      />
      {save.error && <ErrorText>{messageOf(save.error)}</ErrorText>}
    </>
  );
}

/** What new own appointments start with. */
export function ReminderDialog({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const { data, error, refetch } = useCalendarSettings();
  const [chosen, setChosen] = useState<CalendarReminder | null | undefined>(undefined);
  const save = useMutation({
    meta: SILENT,
    mutationFn: async (defaultReminder: CalendarReminder | null) => {
      const res = await getContractsClient().calendar.settings.save({ body: { defaultReminder } });
      if (res.status !== 200) throw failure(res);
      return res.body;
    },
    onSuccess: (saved) => {
      queryClient.setQueryData(SETTINGS_KEY, saved);
      onClose();
    },
  });
  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogFrame title="Erinnerungen" className="sm:max-w-[440px]">
        {data ? (
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (chosen === undefined) onClose();
              else if (!save.isPending) save.mutate(chosen);
            }}
          >
            <ReminderSelect
              label="Neue eigene Termine"
              value={chosen === undefined ? data.defaultReminder : chosen}
              hint="An ganztägige Termine erinnern wir am Vortag um 18 Uhr. Bei Terminen in Projekten schaltest du die Erinnerung am Termin ein."
              onChange={setChosen}
            />
            {save.error && <ErrorText>{messageOf(save.error)}</ErrorText>}
            <button type="submit" disabled={save.isPending} className={`${primaryButton} self-end`}>
              Speichern
            </button>
          </form>
        ) : error ? (
          <div className="flex flex-col items-start gap-2">
            <ErrorText>{messageOf(error)}</ErrorText>
            <button type="button" className={plainButton} onClick={() => void refetch()}>
              Nochmal versuchen
            </button>
          </div>
        ) : (
          <p className="m-0 text-muted-foreground">Wird geladen …</p>
        )}
      </DialogFrame>
    </Dialog>
  );
}
