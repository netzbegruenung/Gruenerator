import { type FriendId, type MonitorLocale, type MonitorSnapshot } from '@gruenerator/contracts';
import { useFriends } from '@gruenerator/shared/hooks';
import { type ReactNode, useRef, useState } from 'react';

import { type BriefingCardId } from './BriefingCard';
import { NewsCard } from './NewsCard';
import { KeywordsCard, ThemenCard, XTrendsCard } from './SignalCards';
import { type BriefingNews } from './useBriefingNews';

import { DashboardPage } from '@/components/dashboard/DashboardPage';
import { FriendArea } from '@/features/friends/FriendArea';
import { FriendLvPostsCard } from '@/features/friends/FriendLvPostsCard';
import { FriendMeadow } from '@/features/friends/FriendMeadow';
import { FriendsTitle } from '@/features/friends/FriendsTitle';
import { FriendTwigs } from '@/features/friends/FriendTwigs';
import { PeekSlot } from '@/features/friends/PeekSlot';
import { useFriendLvPosts } from '@/features/friends/useFriendLatest';
import { CARD_FRIEND, useFriendMotion } from '@/features/friends/useFriendMotion';

/** Eingeklappt zwei Meldungen je Karte. */
const COLLAPSED_NEWS = 2;

export interface BriefingViewProps {
  locale: MonitorLocale;
  /** `null`, solange er lädt oder wenn es auf der Instanz noch keinen gibt. */
  snapshot: MonitorSnapshot | null;
  snapshotPending: boolean;
  news: BriefingNews;
  open: BriefingCardId | null;
  onToggle: (card: BriefingCardId) => void;
  /** Hängt `?locale=` an interne Links (`useMonitorLocaleParam`). */
  withLocale: (path: string) => string;
}

/**
 * /friends: je Friend ein Bereich. Bei Groala steht, was ansteht und was in den
 * Nachrichten läuft, bei Soli die Idee für heute mit Keywords und X-Trends. Die
 * Seite informiert nur; in die Chats führt die Seitenleiste.
 */
export function BriefingView({
  locale,
  snapshot,
  snapshotPending,
  news,
  open,
  onToggle,
  withLocale,
}: BriefingViewProps) {
  const { data: friends } = useFriends();
  const [adjusting, setAdjusting] = useState<readonly FriendId[]>([]);
  const figureRefs = useRef<Partial<Record<FriendId, HTMLElement | null>>>({});
  const cardRefs = useRef<Partial<Record<BriefingCardId, HTMLElement | null>>>({});
  const awake = (id: FriendId) => friends?.some((f) => f.id === id && f.proactive) ?? false;
  const on = { assistenz: awake('assistenz'), social: awake('social') };
  const { gesture, peek, dismissPeek, greet } = useFriendMotion({
    on,
    paused: adjusting.length > 0,
    figureRefs,
    cardRefs,
  });

  // In Österreich gibt es keine Landesverbände mit Instagram-Bestand.
  const lv = useFriendLvPosts(locale !== 'at' && !!friends?.some((f) => f.id === 'social'));
  // Ohne etwas zu zeigen keine Karte: abgewählt, oder der LV hat keine Posts.
  const showLvPosts = lv.data ? lv.data.status === 'unset' || lv.data.posts.length > 0 : lv.isError;

  // Noch ladend → Platzhalter; geladen, aber ohne Snapshot → leere Karten.
  const pick = <T,>(value: (s: MonitorSnapshot) => T, empty: T): T | null =>
    snapshotPending ? null : snapshot ? value(snapshot) : empty;

  const state = (id: BriefingCardId) => ({
    id,
    heading: 'h3' as const,
    open: open === id,
    onToggle: () => {
      if (open !== id) greet(id);
      onToggle(id);
    },
  });

  const slot = (id: BriefingCardId, card: ReactNode, stretch = false) => (
    <PeekSlot
      ref={(el) => {
        cardRefs.current[id] = el;
      }}
      card={id}
      stretch={stretch}
      peek={peek}
      onDismiss={dismissPeek}
    >
      {card}
    </PeekSlot>
  );

  const area = (friendId: FriendId, cardCount: number, cards: (roomy: boolean) => ReactNode) => (
    <FriendArea
      friendId={friendId}
      locale={locale}
      cardCount={cardCount}
      adjusting={adjusting.includes(friendId)}
      onAdjust={(next) =>
        setAdjusting((ids) =>
          next ? [...ids, friendId] : ids.filter((other) => other !== friendId)
        )
      }
      gesture={gesture}
      openCard={open && CARD_FRIEND[open] === friendId ? open : null}
      figureRef={(el) => {
        figureRefs.current[friendId] = el;
      }}
    >
      {cards}
    </FriendArea>
  );

  return (
    <DashboardPage
      neutral
      backdrop={<FriendTwigs />}
      footer={<FriendMeadow on={on} />}
      aria-busy={snapshotPending}
    >
      <FriendsTitle />

      <div className="flex flex-col gap-[clamp(56px,6vw,84px)]">
        {area('assistenz', news.landesverbaende ? 4 : 3, (roomy) => (
          <>
            {slot(
              'themen',
              <ThemenCard
                state={state('themen')}
                topics={pick((s) => s.topics, [])}
                collapsed={roomy ? 9 : 5}
                fit={!roomy}
                withLocale={withLocale}
              />,
              !roomy
            )}
            {slot(
              'wichtig',
              <NewsCard
                state={state('wichtig')}
                title="Heute wichtig"
                list={news.important}
                collapsed={COLLAPSED_NEWS}
                emptyText="Gerade keine Meldungen."
              />
            )}
            {slot(
              'gruene',
              <NewsCard
                state={state('gruene')}
                title="Über die Grünen"
                list={news.greens}
                collapsed={COLLAPSED_NEWS}
                emptyText="Keine Berichte über die Grünen in den letzten 24 Stunden."
              />
            )}
            {news.landesverbaende &&
              slot(
                'landesverbaende',
                <NewsCard
                  state={state('landesverbaende')}
                  title="Landesverbände"
                  list={news.landesverbaende}
                  collapsed={COLLAPSED_NEWS}
                  emptyText="Die Landesverbände haben in den letzten sieben Tagen nichts veröffentlicht."
                />
              )}
          </>
        ))}
        {area('social', showLvPosts ? 3 : 2, (roomy) => (
          <>
            {slot(
              'keywords',
              <KeywordsCard
                state={state('keywords')}
                keywords={pick((s) => s.keywords, [])}
                collapsed={roomy ? 12 : 6}
                fit={!roomy && open !== 'keywords' && open !== 'trends'}
              />,
              !roomy
            )}
            {slot(
              'trends',
              <XTrendsCard
                state={state('trends')}
                trends={pick((s) => s.socialTrends, [])}
                collapsed={roomy ? 12 : 6}
                fit={!roomy && open !== 'keywords' && open !== 'trends'}
                locale={locale}
              />,
              !roomy
            )}
            {showLvPosts &&
              slot(
                'lvposts',
                <FriendLvPostsCard
                  state={state('lvposts')}
                  data={lv.data ?? null}
                  onRetry={() => void lv.refetch()}
                  locale={locale}
                />
              )}
          </>
        ))}
      </div>
    </DashboardPage>
  );
}
