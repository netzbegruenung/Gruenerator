import {
  FRIEND_RUN_HOURS,
  type FriendFeedback,
  type FriendLatestResponse,
  type MonitorLocale,
  type SocialFriendSettingsResponse,
} from '@gruenerator/contracts';
import { cn } from '@gruenerator/ui';
import { ThumbsDown, ThumbsUp } from 'lucide-react';
import { Fragment } from 'react';

import { CARD_FOOT, CARD_TITLE, MAIN_BUTTON, TEXT_BUTTON } from './friendStyles';
import { berlinHour, shortDay } from './friendTime';
import { useRateFriendMessage } from './useFriendLatest';
import { useOpenFriendChat } from './useOpenFriendChat';

import { Markdown } from '@/components/common/Markdown';
import { DASH_FOCUS, DASH_MUTED } from '@/components/dashboard/dashboardStyles';
import { FriendSharepicPreview } from '@/features/admin/components/FriendSharepicPreview';

type Idea = NonNullable<FriendLatestResponse['latest']>;

const POST_DRAFT = 'Mach mir aus deinem Vorschlag einen fertigen Post.';

function Sources({ sources }: { sources: Idea['sources'] }) {
  return (
    <p className={cn('m-0 text-sm', DASH_MUTED)}>
      Angeregt von:{' '}
      {sources.map(({ label, url }, i) => (
        <Fragment key={`${label}-${url ?? ''}`}>
          {i > 0 && ', '}
          {url ? (
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className={cn('rounded-sm text-inherit underline', DASH_FOCUS)}
            >
              {label}
            </a>
          ) : (
            label
          )}
        </Fragment>
      ))}
    </p>
  );
}

const THUMBS = [
  { value: 'positive', label: 'Gute Idee', Icon: ThumbsUp },
  { value: 'negative', label: 'Passt nicht', Icon: ThumbsDown },
] as const satisfies readonly { value: FriendFeedback; label: string; Icon: typeof ThumbsUp }[];

function Thumbs({ idea }: { idea: Idea }) {
  const { mutate } = useRateFriendMessage('social');
  return (
    <span className="flex">
      {THUMBS.map(({ value, label, Icon }) => {
        const chosen = idea.feedback === value;
        return (
          <button
            key={value}
            type="button"
            aria-label={label}
            aria-pressed={chosen}
            title={label}
            onClick={() => mutate({ messageId: idea.messageId, value: chosen ? null : value })}
            className={cn(
              'flex size-11 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent p-0',
              chosen ? 'text-(--dash-mg)' : DASH_MUTED,
              DASH_FOCUS
            )}
          >
            <Icon aria-hidden className={cn('size-5', chosen && 'fill-(--dash-mg-tint)')} />
          </button>
        );
      })}
    </span>
  );
}

/** Warum heute (noch) keine neue Idee da ist. */
function waitingText(today: FriendLatestResponse['today'], hour: number): string {
  if (today === 'pending') return 'Soli schaut gerade nach.';
  if (today === 'failed') return 'Das Nachsehen hat heute noch nicht geklappt.';
  if (today === null && berlinHour(new Date()) < hour)
    return `Soli schaut heute ab ${hour} Uhr, ob es einen neuen Anlass gibt.`;
  return 'Heute gibt es keinen neuen Anlass.';
}

/** „Idee für heute“: Solis letzter Vorschlag, oder was hier bald steht. */
export function FriendIdeaCard({
  data: { today, latest },
  settings,
  hasChat,
  day,
  locale,
}: {
  data: FriendLatestResponse;
  settings: SocialFriendSettingsResponse;
  hasChat: boolean;
  day: string;
  locale: MonitorLocale;
}) {
  const { open, isPending } = useOpenFriendChat();
  const hour = settings.runHour ?? FRIEND_RUN_HOURS.social.start;

  if (!latest) {
    return (
      <>
        <h3 className={CARD_TITLE}>Idee für heute</h3>
        <p className="m-0">
          Soli schaut jeden Tag ab {hour} Uhr, ob es einen Anlass zum Posten gibt.
        </p>
        <p className={cn('m-0', DASH_MUTED)}>Die erste Idee steht dann hier.</p>
        {/* Soli schreibt nur in einen Chat, den die Person schon einmal geöffnet hat. */}
        {!hasChat && (
          <p className="m-0">Öffne dafür einmal euren Chat, sonst kann Soli dir nicht schreiben.</p>
        )}
        <div className={CARD_FOOT}>
          <button
            type="button"
            className={MAIN_BUTTON}
            disabled={isPending}
            onClick={() => open('social')}
          >
            Chat öffnen
          </button>
        </div>
      </>
    );
  }

  const fresh = latest.day === day;
  return (
    <>
      <h3 className={CARD_TITLE}>
        {fresh ? 'Idee für heute' : `Letzte Idee · ${shortDay(latest.day, locale)}`}
      </h3>
      {!fresh && <p className={cn('m-0', DASH_MUTED)}>{waitingText(today, hour)}</p>}
      <div className="flex flex-wrap gap-x-8 gap-y-6">
        <div className="flex min-w-0 flex-[1_1_270px] flex-col gap-4">
          <div className="friend-idea max-w-[62ch] [overflow-wrap:anywhere]">
            <Markdown fallback={<p>{latest.text}</p>}>{latest.text}</Markdown>
          </div>
          {latest.sources.length > 0 && <Sources sources={latest.sources} />}
        </div>
        {fresh && latest.sharepic && (
          <div className="w-full max-w-[260px] shrink-0">
            <FriendSharepicPreview
              variant={latest.sharepic}
              fallback={
                // Bleibt stehen, wenn das Zeichnen scheitert: deshalb Text statt eines Ladegerüsts.
                <div
                  className={cn(
                    'flex aspect-4/5 items-center justify-center rounded-lg bg-(--dash-mg-tint) text-sm',
                    DASH_MUTED
                  )}
                >
                  Sharepic-Entwurf
                </div>
              }
            />
          </div>
        )}
      </div>
      <div className={CARD_FOOT}>
        <button
          type="button"
          className={MAIN_BUTTON}
          disabled={isPending}
          onClick={() => open('social', POST_DRAFT)}
        >
          Mit Soli posten
        </button>
        <button
          type="button"
          className={TEXT_BUTTON}
          disabled={isPending}
          onClick={() => open('social')}
        >
          Im Chat ansehen
        </button>
        <Thumbs idea={latest} />
      </div>
    </>
  );
}
