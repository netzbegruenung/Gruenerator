import { type FriendId, type MonitorLocale } from '@gruenerator/contracts';
import { getFriend } from '@gruenerator/shared/agents';
import { useFriends } from '@gruenerator/shared/hooks';
import { berlinDay } from '@gruenerator/shared/utils';
import { cn } from '@gruenerator/ui';
import { type ReactNode, type Ref, useEffect, useState } from 'react';

import { FriendDayCard } from './FriendDayCard';
import { FriendFigure } from './FriendFigure';
import { friendAreas, friendRows } from './friendLayout';
import { FriendLvPostsCard, LV_POSTS_TITLE } from './FriendLvPostsCard';
import { FriendMessagesCard } from './FriendMessagesCard';
import { friendPose } from './friendPoses';
import { FRIEND_CARD } from './friendStyles';
import { CardSkeleton, FriendUnavailable } from './FriendTileStates';
import { FriendSideTwig } from './FriendTwigs';
import { useFriendLatest, useFriendLvPosts } from './useFriendLatest';
import { type FriendGesture } from './useFriendMotion';

import { DASH_DISPLAY, DASH_HEADING, DASH_MUTED } from '@/components/dashboard/dashboardStyles';
import { type BriefingCardId } from '@/features/monitor/briefing/BriefingCard';
import { useEditFriendSettings } from '@/features/settings/friends/useEditFriendSettings';

const CHEER_MS = 1_300;

const TEXT: Record<FriendId, { role: string; main: string }> = {
  assistenz: {
    role: 'Stellt dir morgens zusammen, was auf deinen Boards und im Kalender ansteht und was in den Medien läuft.',
    main: 'Groalas Übersicht',
  },
  social: {
    role: 'Schaut jeden Tag, was Grüne posten und welche Anlässe anstehen, und schlägt dir passende Posts vor.',
    main: LV_POSTS_TITLE,
  },
};

/** Schmal stehen Nachrichten und große Karte über die ganze Breite vor den anderen. */
const MESSAGES_SLOT = '-order-2 flex-[1_1_100%]';
const MAIN_SLOT = '-order-1 flex-[1_1_100%]';

/**
 * Der Bereich eines Friends: Name und Figur, rechts oben die Nachrichten-Karte,
 * daneben seine eigene Karte (Groalas Übersicht, bei Soli die neuesten Posts der
 * Landesverbände) und die Karten, die zu ihm gehören.
 */
export function FriendArea({
  friendId,
  locale,
  cardCount,
  adjusting,
  onAdjust,
  gesture,
  openCard = null,
  figureRef,
  children,
}: {
  friendId: FriendId;
  locale: MonitorLocale;
  cardCount: number;
  adjusting: boolean;
  onAdjust: (open: boolean) => void;
  gesture: FriendGesture | null;
  /** Die offene Karte dieses Bereichs. */
  openCard?: BriefingCardId | null;
  /** Auf der Oberkante dieses Elements steht die Figur. */
  figureRef?: Ref<HTMLDivElement>;
  /** Die Karten; `roomy`, wenn sie neben sich Platz für mehr haben. */
  children: (roomy: boolean) => ReactNode;
}) {
  const { title } = getFriend(friendId);
  const { role, main } = TEXT[friendId];
  const friends = useFriends();
  const { settings: query, set } = useEditFriendSettings(friendId);
  const [day] = useState(() => berlinDay(new Date()));
  const [hover, setHover] = useState(false);
  const [cheering, setCheering] = useState(false);
  const [mainOpen, setMainOpen] = useState(false);

  useEffect(() => {
    if (!cheering) return;
    const timer = window.setTimeout(() => setCheering(false), CHEER_MS);
    return () => window.clearTimeout(timer);
  }, [cheering]);

  const summary = friends.data?.find((friend) => friend.id === friendId);
  const settings = summary ? query.data : undefined;
  const failed = !settings && (friends.isError || (!!summary && query.isError));
  // Solange die Einstellungen laden, sagt die Liste, ob die große Karte kommt.
  const on = !failed && (settings?.proactive ?? summary?.proactive ?? false);
  const hidden = !!friends.data && !summary;
  const open = adjusting && !!settings;

  const isGroala = friendId === 'assistenz';
  const latest = useFriendLatest(friendId, isGroala && on);
  // In Österreich gibt es keine Landesverbände mit Instagram-Bestand.
  const wantsPosts = !isGroala && locale !== 'at';
  const posts = useFriendLvPosts(wantsPosts && !!summary);
  const mainQuery = isGroala ? latest : posts;

  const briefing = latest.data?.latest?.day === day ? latest.data.latest.briefing : null;
  const postCount = posts.data?.posts.length;
  const layout = {
    main: isGroala ? on : wantsPosts && (summary ? postCount !== 0 : friends.isPending),
    // Genug für zwei Drittel der Breite? Ein ruhiger Tag kommt mit einem Drittel aus.
    big: mainQuery.data
      ? isGroala
        ? !!briefing?.sections.length
        : !!postCount
      : !mainQuery.isError,
    tall: !isGroala && (postCount ?? 3) >= 3,
    adjusting: open,
    cardCount,
    messages: !hidden,
  };
  const besideMain = layout.tall
    ? openCard === 'keywords' || openCard === 'trends'
    : openCard === 'themen' || openCard === 'keywords';
  const mainState = { open: mainOpen, onToggle: () => setMainOpen(!mainOpen) };

  const mainCard =
    settings?.friendId === 'assistenz'
      ? latest.data && (
          <FriendDayCard
            data={latest.data}
            settings={settings}
            day={day}
            locale={locale}
            {...mainState}
          />
        )
      : posts.data && <FriendLvPostsCard data={posts.data} locale={locale} {...mainState} />;

  return (
    <section aria-label={hidden ? undefined : title} className="@container/friend">
      {!hidden && (
        <header className="relative flex min-h-[118px] flex-col justify-end gap-1 pr-28 pb-4 @min-[640px]/friend:min-h-[152px] @min-[640px]/friend:pr-52 @min-[640px]/friend:pb-[22px]">
          <h2
            className={cn(
              'm-0 text-[clamp(34px,3.4vw,44px)] font-bold leading-[1.1] tracking-[-0.01em]',
              DASH_DISPLAY,
              DASH_HEADING
            )}
          >
            {title}
          </h2>
          <p className={cn('m-0 max-w-[62ch] text-[17px] leading-[1.4]', DASH_MUTED)}>{role}</p>
          {settings && (
            // Nur für die Maus: Tastatur und Vorlesen nutzen „Anpassen“.
            <div
              aria-hidden="true"
              className="friend-stand"
              data-friend={friendId}
              onMouseEnter={() => setHover(true)}
              onMouseLeave={() => setHover(false)}
              onClick={() => {
                setCheering(true);
                onAdjust(!adjusting);
              }}
            >
              <FriendFigure
                friendId={friendId}
                pose={friendPose({
                  friendId,
                  off: !on,
                  cheering,
                  gesture: gesture?.friendId === friendId ? gesture.pose : null,
                  open,
                  hover,
                  day,
                })}
              />
            </div>
          )}
        </header>
      )}

      <div
        ref={figureRef}
        style={{
          gridTemplateAreas: friendAreas(friendId, layout),
          gridTemplateRows: friendRows(friendId, layout, besideMain || mainOpen) ?? undefined,
        }}
        className={cn(
          'relative flex flex-wrap gap-2.5 @min-[640px]/friend:gap-4 @min-[976px]/friend:grid @min-[976px]/friend:grid-cols-6',
          (openCard || mainOpen) && 'items-start'
        )}
      >
        {!hidden && <FriendSideTwig side={friendId === 'social' ? 'rechts' : 'links'} />}
        {failed ? (
          <FriendUnavailable
            text={`${title} ist gerade nicht erreichbar.`}
            onRetry={() => {
              if (friends.isError) void friends.refetch();
              if (query.isError) void query.refetch();
            }}
            area="messages"
            className={MESSAGES_SLOT}
          />
        ) : settings ? (
          <FriendMessagesCard
            friendId={friendId}
            settings={settings}
            hasChat={!!summary?.threadId}
            set={(patch) => {
              if (patch.proactive) setCheering(true);
              set(patch);
            }}
            adjusting={open}
            onAdjust={onAdjust}
            className={MESSAGES_SLOT}
          />
        ) : (
          !hidden && <CardSkeleton area="messages" className={MESSAGES_SLOT} />
        )}

        {layout.main &&
          (mainQuery.isError && !mainQuery.data ? (
            <FriendUnavailable
              text="Das ließ sich gerade nicht laden."
              onRetry={() => void mainQuery.refetch()}
              area="main"
              className={MAIN_SLOT}
            />
          ) : mainCard ? (
            <section
              aria-label={main}
              style={{ gridArea: 'main' }}
              className={cn(FRIEND_CARD, MAIN_SLOT, !besideMain && 'self-stretch')}
            >
              {mainCard}
            </section>
          ) : (
            <CardSkeleton area="main" className={cn(MAIN_SLOT, 'min-h-[300px]')} />
          ))}

        {/* Neben der aufgeklappten großen Karte behalten sie ihre Höhe. */}
        {children(!layout.main || !layout.big || mainOpen)}
      </div>
    </section>
  );
}
