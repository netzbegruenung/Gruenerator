import {
  type CalendarEvent,
  type CalendarEventPlace,
  type CalendarReminder,
  CALENDAR_EVENT_TITLE_MAX,
  CALENDAR_EVENT_LOCATION_MAX,
  CALENDAR_EVENT_DESCRIPTION_MAX,
} from '@gruenerator/contracts';
import { ApiError } from '@gruenerator/shared/api';
import { addDays } from '@gruenerator/shared/utils';
import { cn, Dialog, DialogFrame, Textarea } from '@gruenerator/ui';
import { type FormEvent, type RefObject, useEffect, useRef, useState } from 'react';

import { TimeField } from '../../../components/common/TimeField';
import { useAuthStore } from '../../../stores/authStore';
import { plainButton, primaryButton } from '../components/buttons';
import { ErrorText } from '../components/ErrorText';
import { textField } from '../components/fields';
import { messageOf } from '../useMeetings';

import {
  endsBeforeStart,
  type EventChange,
  type EventTimes,
  isComplete,
  keepLength,
  stamp,
  timesOfEvent,
  whenOf,
} from './eventTimes';
import { when } from './ExternalEntryDialog';
import { OwnReminder, ReminderSelect, useCalendarSettings } from './Reminders';
import { useAppointment, useRemoveAppointment, useSaveAppointment } from './useAppointments';

/** The calendars an appointment can lie in. */
export interface EventPlaces {
  /** The own calendars, without „Termine“. */
  own: { id: string; name: string }[];
  projects: { id: string; name: string }[];
}

/** An appointment that is not entered yet. */
export interface EventDraft {
  times: EventTimes;
  place: CalendarEventPlace;
}

const DEFAULT_NAME = 'Termine';

const placeValue = (place: CalendarEventPlace) =>
  place.kind === 'project' ? `project:${place.groupId}` : `own:${place.calendarId ?? ''}`;

function placeOf(value: string): CalendarEventPlace {
  const [kind, id] = value.split(':') as ['own' | 'project', string];
  return kind === 'project' ? { kind, groupId: id } : { kind, calendarId: id || null };
}

function placeName(place: CalendarEventPlace, { own, projects }: EventPlaces): string {
  if (place.kind === 'project') {
    return projects.find(({ id }) => id === place.groupId)?.name ?? 'Projekt';
  }
  if (!place.calendarId) return DEFAULT_NAME;
  return own.find(({ id }) => id === place.calendarId)?.name ?? 'Eigener Kalender';
}

interface Fields {
  title: string;
  location: string;
  description: string;
  /** `placeValue` */
  place: string;
  times: EventTimes;
  /** Undefined: left to the default, which for a new one the server knows. */
  reminder?: CalendarReminder | null;
}

const fieldsOf = (event: CalendarEvent): Fields => ({
  title: event.title,
  location: event.location ?? '',
  description: event.description ?? '',
  place: placeValue(event.place),
  times: timesOfEvent(event),
  reminder: event.reminder,
});

const newFields = ({ times, place }: EventDraft): Fields => ({
  title: '',
  location: '',
  description: '',
  place: placeValue(place),
  times,
});

const text = (value: string) => value.trim() || null;

/** Only what was changed, so a title someone else changed meanwhile is left alone. */
function changes(before: Fields, after: Fields) {
  return {
    ...(after.title.trim() !== before.title && { title: after.title.trim() }),
    ...(after.location !== before.location && { location: text(after.location) }),
    ...(after.description !== before.description && { description: text(after.description) }),
    ...(after.place !== before.place && { place: placeOf(after.place) }),
    ...(JSON.stringify(whenOf(after.times)) !== JSON.stringify(whenOf(before.times)) && {
      when: whenOf(after.times),
    }),
    ...(after.reminder !== before.reminder && { reminder: after.reminder }),
  };
}

function PlaceSelect({
  value,
  places,
  onChange,
}: {
  value: string;
  places: EventPlaces;
  onChange: (value: string) => void;
}) {
  const own = [{ id: '', name: DEFAULT_NAME }, ...places.own];
  // Where it lies now stays on offer, even if that list is missing or no longer has it.
  const current = placeOf(value);
  const isListed =
    current.kind === 'project'
      ? places.projects.some(({ id }) => id === current.groupId)
      : own.some(({ id }) => id === (current.calendarId ?? ''));
  return (
    <div className="flex flex-col gap-1">
      <label className="flex flex-col gap-1">
        Kalender
        <select value={value} onChange={(e) => onChange(e.target.value)} className={textField}>
          {!isListed && <option value={value}>{placeName(current, places)}</option>}
          <optgroup label="Meine Kalender">
            {own.map(({ id, name }) => (
              <option key={id} value={`own:${id}`}>
                {name}
              </option>
            ))}
          </optgroup>
          {places.projects.length > 0 && (
            <optgroup label="Projekte">
              {places.projects.map(({ id, name }) => (
                <option key={id} value={`project:${id}`}>
                  {name}
                </option>
              ))}
            </optgroup>
          )}
        </select>
      </label>
      {current.kind === 'project' && (
        <p className="m-0 text-sm text-muted-foreground">Alle im Projekt sehen den Termin.</p>
      )}
    </div>
  );
}

function TimeRow({
  label,
  day,
  time,
  allDay,
  after,
  isWrong = false,
  errorId,
  onDay,
  onTime,
}: {
  label: 'Beginn' | 'Ende';
  day: string;
  time: string;
  allDay: boolean;
  /** Offers only times after this one. */
  after?: string;
  isWrong?: boolean;
  errorId?: string;
  onDay: (day: string) => void;
  onTime: (time: string) => void;
}) {
  const invalid = isWrong ? { 'aria-invalid': true, 'aria-describedby': errorId } : {};
  return (
    <div className="flex flex-col gap-1">
      <span aria-hidden>{label}</span>
      <div className="flex gap-2">
        <input
          type="date"
          aria-label={label}
          required
          value={day}
          onChange={(e) => onDay(e.target.value)}
          className={cn(textField, 'min-w-0 flex-[3]')}
          {...invalid}
        />
        {!allDay && (
          <TimeField
            aria-label={`${label}, Uhrzeit`}
            required
            value={time}
            after={after}
            onChange={onTime}
            className={cn(textField, 'min-w-0 flex-[2] px-0 dark:bg-background')}
            {...invalid}
          />
        )}
      </div>
    </div>
  );
}

function EventForm({
  id,
  stored,
  initial,
  places,
  titleRef,
  isDirtyRef,
  isWritingRef,
  onChanged,
  onSaved,
  onClose,
}: {
  /** Null: a new one. */
  id: string | null;
  /** The appointment as it was read; null for a new one. */
  stored: CalendarEvent | null;
  initial: Fields;
  places: EventPlaces;
  titleRef: RefObject<HTMLInputElement | null>;
  /** Told to the dialog, which then ignores a click beside it. */
  isDirtyRef: RefObject<boolean>;
  isWritingRef: RefObject<boolean>;
  onChanged: (change: EventChange) => void;
  /** Closes after the server has written something. */
  onSaved: () => void;
  onClose: () => void;
}) {
  const [before] = useState(initial);
  const [fields, setFields] = useState(initial);
  /** The last complete start, from which the length is kept. */
  const lastStart = useRef(stamp(initial.times.startDay, initial.times.startTime));
  const settings = useCalendarSettings();
  const save = useSaveAppointment(onChanged);
  const removal = useRemoveAppointment(onChanged);
  const isBusy = save.isPending || removal.isPending;
  const isUnsaved = isBusy || JSON.stringify(fields) !== JSON.stringify(before);
  useEffect(() => {
    isDirtyRef.current = isUnsaved;
    isWritingRef.current = isBusy;
  }, [isDirtyRef, isWritingRef, isUnsaved, isBusy]);

  const set = (patch: Partial<Fields>) => setFields((current) => ({ ...current, ...patch }));
  const setTimes = (patch: Partial<EventTimes>) => set({ times: { ...fields.times, ...patch } });
  const setStart = (patch: Partial<EventTimes>) => {
    const times = { ...fields.times, ...patch };
    const start = stamp(times.startDay, times.startTime);
    if (Number.isNaN(start)) return set({ times });
    set({ times: keepLength(times, lastStart.current) });
    lastStart.current = start;
  };

  const { times } = fields;
  const isBackwards = isComplete(times) && endsBeforeStart(times);
  const isReady = !!fields.title.trim() && isComplete(times) && !isBackwards;
  const error = save.error ?? removal.error;
  const isInProject = placeOf(fields.place).kind === 'project';
  const reminder =
    fields.reminder !== undefined
      ? fields.reminder
      : isInProject
        ? null
        : settings.data?.defaultReminder;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!isReady || isBusy) return;
    if (id === null) {
      save.mutate(
        {
          id,
          body: {
            title: fields.title.trim(),
            location: text(fields.location),
            description: text(fields.description),
            place: placeOf(fields.place),
            when: whenOf(times),
            ...(fields.reminder !== undefined && { reminder: fields.reminder }),
          },
        },
        { onSuccess: onSaved }
      );
      return;
    }
    const body = changes(before, fields);
    if (Object.keys(body).length === 0) return onClose();
    save.mutate({ id, body }, { onSuccess: onSaved });
  };

  return (
    <form className="flex flex-col gap-4" onSubmit={submit}>
      <label className="flex flex-col gap-1">
        Titel
        <input
          ref={titleRef}
          type="text"
          required
          value={fields.title}
          maxLength={CALENDAR_EVENT_TITLE_MAX}
          onChange={(e) => set({ title: e.target.value })}
          className={textField}
        />
      </label>
      <label className="flex min-h-11 cursor-pointer items-center gap-2">
        <input
          type="checkbox"
          className="size-4 accent-primary-600"
          checked={times.allDay}
          onChange={(e) => setTimes({ allDay: e.target.checked })}
        />
        Ganztägig
      </label>
      <TimeRow
        label="Beginn"
        day={times.startDay}
        time={times.startTime}
        allDay={times.allDay}
        onDay={(startDay) => setStart({ startDay })}
        onTime={(startTime) => setStart({ startTime })}
      />
      <TimeRow
        label="Ende"
        day={times.endDay}
        time={times.endTime}
        allDay={times.allDay}
        {...(times.endDay === times.startDay && { after: times.startTime })}
        isWrong={isBackwards}
        errorId="event-end-error"
        onDay={(endDay) => setTimes({ endDay })}
        onTime={(endTime) => setTimes({ endTime })}
      />
      {isBackwards && (
        <div id="event-end-error">
          <ErrorText>Das Ende liegt vor dem Beginn.</ErrorText>
        </div>
      )}
      <PlaceSelect value={fields.place} places={places} onChange={(place) => set({ place })} />
      <ReminderSelect
        value={reminder}
        allDay={times.allDay}
        {...(isInProject && { hint: 'Nur du wirst erinnert.' })}
        onChange={(chosen) => set({ reminder: chosen })}
      />
      <label className="flex flex-col gap-1">
        Ort
        <input
          type="text"
          value={fields.location}
          maxLength={CALENDAR_EVENT_LOCATION_MAX}
          onChange={(e) => set({ location: e.target.value })}
          className={textField}
        />
      </label>
      <label className="flex flex-col gap-1">
        Notiz
        <Textarea
          value={fields.description}
          maxLength={CALENDAR_EVENT_DESCRIPTION_MAX}
          onChange={(e) => set({ description: e.target.value })}
          className={cn(textField, 'h-auto min-h-20 py-2')}
        />
      </label>
      {error && <ErrorText>{messageOf(error)}</ErrorText>}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {stored && (
          <button
            type="button"
            disabled={isBusy}
            className={`${plainButton} mr-auto`}
            onClick={() => removal.mutate(stored, { onSuccess: onSaved })}
          >
            Löschen
          </button>
        )}
        <button type="submit" disabled={!isReady || isBusy} className={primaryButton}>
          Speichern
        </button>
      </div>
    </form>
  );
}

/** What can be read of an appointment one may not change. */
function EventDetails({ event, places }: { event: CalendarEvent; places: EventPlaces }) {
  const locale = useAuthStore((state) => state.locale);
  const time = event.allDay
    ? { allDay: true, start: event.firstDay, end: addDays(event.lastDay, 1) }
    : { allDay: false, start: event.startsAt, end: event.endsAt };
  return (
    <div className="flex flex-col gap-2">
      <p className="m-0">{when(time, locale)}</p>
      <p className="m-0 text-sm text-muted-foreground">{placeName(event.place, places)}</p>
      {event.location && <p className="m-0 break-words">{event.location}</p>}
      {event.description && (
        <p className="m-0 break-words whitespace-pre-wrap">{event.description}</p>
      )}
      <OwnReminder event={event} />
    </div>
  );
}

/** A new appointment (`draft`), or the one with `id`: to change, or only to read. */
export function EventDialog({
  id,
  draft,
  places,
  onChanged,
  onLoaded,
  focusAfterWrite,
  onClose,
}: {
  id: string | null;
  draft: EventDraft | null;
  places: EventPlaces;
  onChanged: (change: EventChange) => void;
  /** The appointment with `id` was read. */
  onLoaded?: (event: CalendarEvent) => void;
  /** Stays on the page, while the entry the dialog was opened from is replaced or gone. */
  focusAfterWrite: RefObject<HTMLElement | null>;
  onClose: () => void;
}) {
  const { data, error, refetch } = useAppointment(id);
  const titleRef = useRef<HTMLInputElement>(null);
  const isDirty = useRef(false);
  const returnFocus = useRef<HTMLElement | null>(null);
  const isWriting = useRef(false);
  const saved = () => {
    returnFocus.current = focusAfterWrite.current;
    onClose();
  };
  /** Closed before the answer: it replaces or removes the entry the focus would go back to. */
  const close = () => {
    if (isWriting.current) returnFocus.current = focusAfterWrite.current;
    onClose();
  };
  useEffect(() => {
    if (data) onLoaded?.(data);
  }, [data, onLoaded]);
  const isGone = error instanceof ApiError && error.status === 404;
  const title =
    id === null
      ? 'Neuer Termin'
      : data
        ? data.canEdit
          ? 'Termin bearbeiten'
          : data.title
        : 'Termin';
  const form = (initial: Fields, stored: CalendarEvent | null) => (
    <EventForm
      id={id}
      stored={stored}
      onSaved={saved}
      initial={initial}
      places={places}
      titleRef={titleRef}
      isDirtyRef={isDirty}
      isWritingRef={isWriting}
      onChanged={onChanged}
      onClose={onClose}
    />
  );
  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && close()}>
      <DialogFrame
        title={title}
        className="sm:max-w-[480px]"
        {...(id === null && { initialFocus: titleRef })}
        returnFocus={returnFocus}
        // A stray click must not throw away what was entered.
        onInteractOutside={(event) => {
          if (isDirty.current) event.preventDefault();
        }}
      >
        {id === null ? (
          draft && form(newFields(draft), null)
        ) : data ? (
          data.canEdit ? (
            form(fieldsOf(data), data)
          ) : (
            <EventDetails event={data} places={places} />
          )
        ) : isGone ? (
          <p className="m-0">Diesen Termin gibt es nicht, oder du darfst ihn nicht sehen.</p>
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
