import {
  FRIEND_RUN_HOURS,
  type FriendBriefing,
  type FriendLatestResponse,
  type FriendSettingsResponse,
  type MonitorLocale,
} from '@gruenerator/contracts';
import { cn } from '@gruenerator/ui';
import { useId, useState } from 'react';
import { Link } from 'react-router-dom';

import { CARD_SUBTITLE, CARD_TITLE, MAIN_BUTTON } from './friendStyles';
import { berlinHour, shortDay } from './friendTime';
import { useOpenFriendChat } from './useOpenFriendChat';

import { DASH_FOCUS, DASH_MUTED } from '@/components/dashboard/dashboardStyles';
import { CardToggle } from '@/features/monitor/briefing/BriefingCard';

type AssistenzSettings = Extract<FriendSettingsResponse, { friendId: 'assistenz' }>;

const ITEM_LINK = cn('rounded-sm text-inherit no-underline hover:underline', DASH_FOCUS);

/** So viele Einträge zeigt ein Abschnitt zugeklappt; der einzige hat zwei Spalten. */
const sectionLimit = (alone: boolean) => (alone ? 6 : 3);

function Section({
  section,
  alone,
  open,
}: {
  section: FriendBriefing['sections'][number];
  /** Der einzige Abschnitt teilt seine Einträge auf zwei Spalten auf. */
  alone: boolean;
  open: boolean;
}) {
  return (
    <div className="min-w-0">
      <h4 className={CARD_SUBTITLE}>{section.title}</h4>
      {section.items.length > 0 && (
        <ul
          className={cn(
            'm-0 grid list-none gap-x-8 gap-y-3.5 p-0',
            alone && '@min-[640px]/friend:grid-cols-2'
          )}
        >
          {section.items.slice(0, open ? section.items.length : sectionLimit(alone)).map((item) => (
            <li
              key={`${item.title}-${item.detail ?? ''}-${item.url ?? ''}`}
              className="leading-[1.4] [overflow-wrap:anywhere]"
            >
              {item.url ? (
                <Link to={item.url} className={ITEM_LINK}>
                  {item.title}
                </Link>
              ) : (
                item.title
              )}
              {item.detail && (
                <span className={cn('block text-sm', DASH_MUTED)}>{item.detail}</span>
              )}
            </li>
          ))}
        </ul>
      )}
      {section.note && <p className={cn('m-0 mt-2', DASH_MUTED)}>{section.note}</p>}
    </div>
  );
}

/** Warum heute (noch) kein Briefing da ist. */
function waitingText(
  today: FriendLatestResponse['today'],
  settings: AssistenzSettings,
  day: string
): string {
  switch (today) {
    case 'posted':
      return 'Das Briefing von heute ist nicht mehr da.';
    case 'silent':
      return 'Heute gibt es nichts Neues für dich.';
    case 'failed':
      return 'Das hat heute noch nicht geklappt. Groala versucht es später noch einmal.';
    case 'pending':
      return 'Groala schreibt gerade dein Briefing.';
    case null: {
      const hour = settings.runHour ?? FRIEND_RUN_HOURS.assistenz.start;
      if (!settings.weekdays.includes(new Date(day).getUTCDay()))
        return 'Für heute hast du kein Briefing eingestellt.';
      return berlinHour(new Date()) < hour
        ? `Groala meldet sich heute ab ${hour} Uhr.`
        : 'Dein Briefing für heute ist noch nicht da.';
    }
  }
}

/** Ein Tag mit Hinweisen, aber ohne Briefing. */
function HintedToday() {
  const { open, isPending } = useOpenFriendChat();
  return (
    <>
      <p className="m-0">Heute gibt es kein Briefing, aber Groala hat dir geschrieben.</p>
      <button
        type="button"
        className={MAIN_BUTTON}
        disabled={isPending}
        onClick={() => open('assistenz')}
      >
        Chat öffnen
      </button>
    </>
  );
}

/** „Groalas Übersicht“: das Briefing von heute, oder warum es noch keins gibt. */
export function FriendDayCard({
  data: { today, hinted, latest },
  settings,
  day,
  locale,
}: {
  data: FriendLatestResponse;
  settings: AssistenzSettings;
  day: string;
  locale: MonitorLocale;
}) {
  const fresh = latest?.day === day ? latest : null;
  const briefing = fresh?.briefing ?? null;
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  const alone = briefing?.sections.length === 1;
  const more = briefing?.sections.some((s) => s.items.length > sectionLimit(alone)) ?? false;
  const title = 'Groalas Übersicht';

  return (
    <>
      {more ? (
        <h3 className="m-0 [font-family:inherit]">
          <CardToggle open={open} onToggle={() => setOpen(!open)} bodyId={bodyId}>
            {title}
          </CardToggle>
        </h3>
      ) : (
        <h3 className={CARD_TITLE}>{title}</h3>
      )}
      {briefing ? (
        <>
          {/* Die Einleitung zählt nur, was darunter steht; allein steht sie an einem ruhigen Tag. */}
          {briefing.sections.length === 0 ? (
            <p className="m-0 max-w-[62ch]">{briefing.intro}</p>
          ) : (
            <div
              id={bodyId}
              className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,225px),1fr))] gap-x-8 gap-y-6"
            >
              {briefing.sections.map((section) => (
                <Section key={section.title} section={section} alone={alone} open={open} />
              ))}
            </div>
          )}
          {briefing.recap && <p className="m-0 max-w-[62ch]">{briefing.recap}</p>}
        </>
      ) : fresh ? (
        <p className="m-0">Dein Briefing für heute steht im Chat.</p>
      ) : (
        <>
          {today === 'silent' && hinted ? (
            <HintedToday />
          ) : (
            <p className="m-0">{waitingText(today, settings, day)}</p>
          )}
          {latest && (
            <p className={cn('m-0', DASH_MUTED)}>
              {`Das Briefing vom ${shortDay(latest.day, locale)} steht noch im Chat.`}
            </p>
          )}
        </>
      )}
    </>
  );
}
