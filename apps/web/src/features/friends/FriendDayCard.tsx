import {
  type AssistenzFriendSettingsResponse,
  type FriendBriefing,
  type FriendLatestResponse,
  type MonitorLocale,
} from '@gruenerator/contracts';
import { friendWaitingText, shortDay } from '@gruenerator/shared/agents';
import { cn } from '@gruenerator/ui';
import { useId } from 'react';
import { Link } from 'react-router-dom';

import { CARD_SUBTITLE, CARD_TITLE, MAIN_BUTTON } from './friendStyles';
import { useOpenFriendChat } from './useOpenFriendChat';

import { DASH_FOCUS, DASH_MUTED } from '@/components/dashboard/dashboardStyles';
import { CardToggle } from '@/features/monitor/briefing/BriefingCard';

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

/** Ein Tag mit Hinweisen, aber ohne Briefing: die Hinweise stehen im Chat. */
function OpenChatButton() {
  const { open, isPending } = useOpenFriendChat();
  return (
    <button
      type="button"
      className={MAIN_BUTTON}
      disabled={isPending}
      onClick={() => open('assistenz')}
    >
      Chat öffnen
    </button>
  );
}

/** „Groalas Übersicht“: das Briefing von heute, oder warum es noch keins gibt. */
export function FriendDayCard({
  data,
  settings,
  day,
  locale,
  open,
  onToggle,
}: {
  data: FriendLatestResponse;
  settings: AssistenzFriendSettingsResponse;
  day: string;
  locale: MonitorLocale;
  open: boolean;
  onToggle: () => void;
}) {
  const { latest } = data;
  const fresh = latest?.day === day ? latest : null;
  const briefing = fresh?.briefing ?? null;
  const bodyId = useId();
  const alone = briefing?.sections.length === 1;
  const more = briefing?.sections.some((s) => s.items.length > sectionLimit(alone)) ?? false;
  const title = 'Groalas Übersicht';

  return (
    <>
      {more ? (
        <h3 className="m-0 [font-family:inherit]">
          <CardToggle open={open} onToggle={onToggle} bodyId={bodyId}>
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
          <p className="m-0">{friendWaitingText(data, settings, day)}</p>
          {data.today === 'silent' && data.hinted && <OpenChatButton />}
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
