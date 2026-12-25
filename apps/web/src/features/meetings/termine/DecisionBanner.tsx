import { type SchedulePoll, type SchedulePollOption } from '@gruenerator/contracts';
import { formatPollDay, pollDayParts, pollSlotToIcs, pollTime } from '@gruenerator/shared/utils';
import { toast } from '@gruenerator/ui';

import { useAuthStore } from '../../../stores/authStore';
import { downloadBlob } from '../../../utils/downloadFile';
import { messageOf } from '../useMeetings';

import { pollPath } from './paths';

const button =
  'min-h-11 cursor-pointer rounded-full border-none font-[inherit] text-widget font-normal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';

/** The fixed date, for everybody who opens the link. */
export function DecisionBanner({
  poll,
  chosen,
  token,
  onReopen,
}: {
  poll: SchedulePoll;
  chosen: SchedulePollOption;
  token: string;
  /** Only for the owner. */
  onReopen: (() => void) | null;
}) {
  const locale = useAuthStore((s) => s.locale);
  const parts = pollDayParts(chosen.day, locale);
  const save = () => {
    const ics = pollSlotToIcs({
      ...chosen,
      uid: chosen.id,
      title: poll.title,
      location: poll.location,
      url: new URL(pollPath(token), window.location.origin).href,
    });
    downloadBlob(new Blob([ics], { type: 'text/calendar;charset=utf-8' }), 'termin.ics').catch(
      (error: Error) => toast.error(messageOf(error))
    );
  };
  return (
    <section
      aria-label="Termin steht"
      className="mb-6 flex flex-wrap items-center gap-x-5 gap-y-4 rounded-widget bg-primary-600 p-4 text-white min-[700px]:p-6"
    >
      <span
        aria-hidden
        className="flex h-[84px] w-[72px] shrink-0 flex-col items-center justify-center rounded-xl bg-white leading-tight text-primary-900"
      >
        <span className="text-sm">{parts.weekday}</span>
        <span className="text-[28px] font-bold">{parts.date}</span>
        <span className="text-sm">{parts.month}</span>
      </span>
      <div className="min-w-0 flex-1 basis-48">
        <span className="block">Termin steht</span>
        <strong className="block text-xl leading-snug">{formatPollDay(chosen.day, locale)}</strong>
        <strong className="block">{pollTime(chosen)}</strong>
        <span className="block">
          {chosen.yes + chosen.maybe} von {poll.answerCount} können
          {chosen.maybe > 0 && `, ${chosen.maybe} davon zur Not`}
        </span>
      </div>
      <div className="flex flex-wrap gap-2 max-[699px]:w-full max-[699px]:gap-x-1">
        <button
          type="button"
          className={`${button} bg-white text-primary-900 hover:bg-primary-50 px-4 max-[699px]:grow min-[700px]:px-5`}
          onClick={save}
        >
          In Kalender speichern
        </button>
        {onReopen && (
          <button
            type="button"
            className={`${button} bg-transparent text-white hover:bg-white/10 px-3 max-[699px]:grow min-[700px]:px-5`}
            onClick={onReopen}
          >
            Wieder öffnen
          </button>
        )}
      </div>
    </section>
  );
}
