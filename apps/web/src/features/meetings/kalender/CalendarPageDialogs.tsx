import {
  CALENDAR_NAME_MAX,
  CALENDAR_SUBSCRIPTION_NAME_MAX,
  calendarColorSchema,
  type CalendarSubscription,
  type OwnCalendar,
} from '@gruenerator/contracts';

import { NameDialog } from '../components/RenameDialog';

import { AddCalendarDialog, type AddWay } from './AddCalendarDialog';
import { CalendarDialog } from './CalendarDialog';
import { useCalendarStore } from './calendarStore';
import { ColorDialog } from './ColorDialog';
import { type CalendarColor } from './colors';
import { type EventDraft } from './EventDialog';
import { FeedDialog, FileDialog } from './ExportDialogs';
import { ReminderDialog } from './Reminders';
import { useColorCalendar, useRenameCalendar } from './useOwnCalendars';
import { useRenameSubscription } from './useSubscriptions';

export type PageDialog =
  | { kind: 'color'; id: string; name: string }
  | { kind: 'create' }
  | { kind: 'rename-own'; calendar: OwnCalendar }
  | { kind: 'event'; draft: EventDraft }
  | { kind: 'add'; way: AddWay }
  | { kind: 'rename'; subscription: CalendarSubscription }
  | { kind: 'reminders' }
  | { kind: 'file' }
  | { kind: 'link' };

function RenameCalendarDialog({
  subscription: { id, name },
  onRenamed,
  onClose,
}: {
  subscription: CalendarSubscription;
  onRenamed: (name: string) => void;
  onClose: () => void;
}) {
  const rename = useRenameSubscription(id, onRenamed);
  return (
    <NameDialog
      title="Kalender umbenennen"
      initial={name}
      maxLength={CALENDAR_SUBSCRIPTION_NAME_MAX}
      rename={rename}
      onClose={onClose}
    />
  );
}

function RenameOwnDialog({
  calendar: { id, name },
  onClose,
}: {
  calendar: OwnCalendar;
  onClose: () => void;
}) {
  const rename = useRenameCalendar(id);
  return (
    <NameDialog
      title="Kalender umbenennen"
      initial={name}
      maxLength={CALENDAR_NAME_MAX}
      rename={rename}
      onClose={onClose}
    />
  );
}

/** The page's dialogs, except the one of an appointment. */
export function CalendarPageDialogs({
  dialog,
  slug,
  ownCalendars,
  onAdded,
  onRenamedSubscription,
  onClose,
}: {
  dialog: PageDialog | null;
  slug: string | null;
  ownCalendars: OwnCalendar[];
  onAdded: () => void;
  onRenamedSubscription: (id: string, name: string) => void;
  onClose: () => void;
}) {
  const chosen = useCalendarStore((state) => state.chosen);
  const chooseColor = useCalendarStore((state) => state.chooseColor);
  const colorCalendar = useColorCalendar();
  const ofDialog =
    dialog?.kind === 'color'
      ? ownCalendars.find(({ id }) => `calendar:${id}` === dialog.id)
      : undefined;
  return (
    <>
      {dialog?.kind === 'color' && (
        <ColorDialog
          name={dialog.name}
          {...(ofDialog
            ? {
                // The colour of an own calendar is stored with it.
                chosen: ofDialog.color,
                colors: calendarColorSchema.options,
                canBeAutomatic: false,
                onChoose: (color: CalendarColor | null) => {
                  const parsed = calendarColorSchema.safeParse(color);
                  if (parsed.success) {
                    colorCalendar.mutate({ id: ofDialog.id, color: parsed.data });
                  }
                },
              }
            : {
                chosen: chosen[dialog.id] ?? null,
                onChoose: (color: CalendarColor | null) => chooseColor(dialog.id, color),
              })}
          onClose={onClose}
        />
      )}
      {dialog?.kind === 'create' && (
        <CalendarDialog taken={ownCalendars.map(({ color }) => color)} onClose={onClose} />
      )}
      {dialog?.kind === 'rename-own' && (
        <RenameOwnDialog calendar={dialog.calendar} onClose={onClose} />
      )}
      {dialog?.kind === 'add' && (
        <AddCalendarDialog way={dialog.way} onAdded={onAdded} onClose={onClose} />
      )}
      {dialog?.kind === 'reminders' && <ReminderDialog onClose={onClose} />}
      {dialog?.kind === 'file' && <FileDialog calendar={slug ?? 'mine'} onClose={onClose} />}
      {dialog?.kind === 'link' && <FeedDialog calendar={slug ?? 'mine'} onClose={onClose} />}
      {dialog?.kind === 'rename' && (
        <RenameCalendarDialog
          subscription={dialog.subscription}
          onRenamed={(name) => onRenamedSubscription(dialog.subscription.id, name)}
          onClose={onClose}
        />
      )}
    </>
  );
}
