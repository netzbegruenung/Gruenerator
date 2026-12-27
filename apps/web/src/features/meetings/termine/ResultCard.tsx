import { type SchedulePoll, type SchedulePollOption } from '@gruenerator/contracts';
import { pollSlotToIcs, pollTime } from '@gruenerator/shared/utils';
import { toast } from '@gruenerator/ui';
import { type Ref, useEffect, useRef, useState } from 'react';
import { PiCheckBold, PiTildeBold, PiXBold } from 'react-icons/pi';
import { Link } from 'react-router-dom';

import { useCanSeeAdminTools } from '../../../config/adminToolsGate';
import { useAuthStore } from '../../../stores/authStore';
import { downloadBlob } from '../../../utils/downloadFile';
import { plainButton, primaryButton } from '../components/buttons';
import { MY_CALENDAR_PATH } from '../paths';
import { messageOf } from '../useMeetings';

import { pollPath } from './paths';
import { dayTitle } from './pollDays';
import { countText, GROUP_LABELS, namesFor } from './pollVotes';

const GROUPS = [
  { vote: 'yes', Icon: PiCheckBold },
  { vote: 'maybe', Icon: PiTildeBold },
  { vote: 'no', Icon: PiXBold },
] as const;

/** „Termin festlegen“, which asks in place before it does. */
function Decide({
  isOpen,
  isSaving,
  onDecide,
}: {
  isOpen: boolean;
  isSaving: boolean;
  onDecide: () => void;
}) {
  const [isAsking, setAsking] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const wasAsking = useRef(false);
  // The button that was pressed is gone either way: the one in its place takes the focus.
  useEffect(() => {
    if (isAsking !== wasAsking.current) button.current?.focus();
    wasAsking.current = isAsking;
  }, [isAsking]);

  if (!isAsking) {
    return (
      <button ref={button} type="button" className={primaryButton} onClick={() => setAsking(true)}>
        Termin festlegen
      </button>
    );
  }
  return (
    <div className="flex max-w-[360px] flex-col gap-3">
      <p id="poll-decide" className="m-0">
        {isOpen && 'Danach kann niemand mehr antworten. '}
        Alle mit Konto werden benachrichtigt.
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          ref={button}
          type="button"
          aria-describedby="poll-decide"
          disabled={isSaving}
          className={primaryButton}
          onClick={onDecide}
        >
          Ja, festlegen
        </button>
        <button
          type="button"
          disabled={isSaving}
          className={plainButton}
          onClick={() => setAsking(false)}
        >
          Abbrechen
        </button>
      </div>
    </div>
  );
}

/** One date in full: the best, the one picked in the list, or the fixed one. */
export function ResultCard({
  poll,
  option,
  label,
  token,
  isSaving,
  onDecide,
  onReopen,
  ref,
}: {
  poll: SchedulePoll;
  option: SchedulePollOption;
  label: string;
  token: string;
  isSaving: boolean;
  /** Null for everybody but the owner. */
  onDecide: (() => void) | null;
  onReopen: (() => void) | null;
  ref: Ref<HTMLElement>;
}) {
  const locale = useAuthStore((s) => s.locale);
  // The calendar shows the fixed date to the owner and to those who answered with an account; not
  // everybody has the calendar yet.
  const hasCalendar = useCanSeeAdminTools();
  const isInCalendar =
    hasCalendar &&
    option.isChosen &&
    (poll.viewer === 'owner' || (poll.viewer === 'account' && poll.myAnswer !== null));
  const save = () => {
    const ics = pollSlotToIcs({
      ...option,
      uid: option.id,
      title: poll.title,
      location: poll.location,
      url: new URL(pollPath(token), window.location.origin).href,
    });
    downloadBlob(new Blob([ics], { type: 'text/calendar;charset=utf-8' }), 'termin.ics').catch(
      (error: Error) => toast.error(messageOf(error))
    );
  };
  const { weekday, date } = dayTitle(option.day, locale, 'short');
  return (
    <section
      ref={ref}
      tabIndex={-1}
      aria-label={label}
      className="flex scroll-mt-24 flex-wrap items-center gap-x-8 gap-y-4 rounded-2xl bg-primary-50 p-4 outline-none sm:p-6 dark:bg-primary-900"
    >
      <div className="min-w-0 flex-[1_1_320px]">
        <p className="m-0 text-primary-600 dark:text-primary-200">{label}</p>
        <p className="m-0 mt-1 text-[clamp(26px,3vw,32px)] leading-tight font-bold break-words">
          {weekday}, {date},{' '}
          <span className="whitespace-nowrap">
            {option.startTime ? pollTime(option) : 'ganztägig'}
          </span>
        </p>
        {poll.answers ? (
          <ul className="m-0 mt-3 flex list-none flex-col gap-1.5 p-0 empty:hidden">
            {GROUPS.map(({ vote, Icon }) => {
              const names = namesFor(poll.answers ?? [], option.id, vote);
              return (
                names && (
                  <li key={vote} className="flex gap-2.5">
                    <Icon aria-hidden className="mt-1 size-4 shrink-0" />
                    <span className="min-w-0 break-words">
                      <span className="sr-only">{GROUP_LABELS[vote]}: </span>
                      {names}
                    </span>
                  </li>
                )
              );
            })}
          </ul>
        ) : (
          <p className="m-0 mt-3">{countText(option)}</p>
        )}
        {isInCalendar && (
          <p className="m-0 mt-3">
            Steht in deinem Kalender.{' '}
            <Link
              to={`${MY_CALENDAR_PATH}?ansicht=liste&datum=${option.day}`}
              className="font-bold text-primary-700 underline dark:text-primary-200"
            >
              Im Kalender ansehen
            </Link>
          </p>
        )}
      </div>
      {option.isChosen ? (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={isInCalendar ? plainButton : primaryButton}
            onClick={save}
          >
            {isInCalendar ? 'Als Datei laden (.ics)' : 'In Kalender speichern'}
          </button>
          {onReopen && (
            <button type="button" disabled={isSaving} className={plainButton} onClick={onReopen}>
              Wieder öffnen
            </button>
          )}
        </div>
      ) : (
        onDecide && (
          <Decide
            key={option.id}
            isOpen={poll.status === 'open'}
            isSaving={isSaving}
            onDecide={onDecide}
          />
        )
      )}
    </section>
  );
}
