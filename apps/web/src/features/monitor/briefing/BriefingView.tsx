import { type FriendId, type MonitorLocale, type MonitorSnapshot } from '@gruenerator/contracts';
import { useFriends } from '@gruenerator/shared/hooks';
import { type ReactNode, useRef, useState } from 'react';

import { TOPIC_CONFIG } from '../topicConfig';

import { type BriefingAsk, type BriefingCardId } from './BriefingCard';
import { NewsCard } from './NewsCard';
import { KeywordsCard, ThemenCard, XTrendsCard } from './SignalCards';
import { type BriefingNews } from './useBriefingNews';

import { DashboardPage } from '@/components/dashboard/DashboardPage';
import { cardDraft } from '@/features/friends/cardDrafts';
import { FriendArea } from '@/features/friends/FriendArea';
import { FriendMeadow } from '@/features/friends/FriendMeadow';
import { FriendsTitle } from '@/features/friends/FriendsTitle';
import { FriendTwigs } from '@/features/friends/FriendTwigs';
import { PeekSlot } from '@/features/friends/PeekSlot';
import { CARD_FRIEND, useFriendMotion } from '@/features/friends/useFriendMotion';
import { useOpenFriendChat } from '@/features/friends/useOpenFriendChat';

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
 * Nachrichten läuft, bei Soli die Idee für heute mit Keywords und X-Trends. Eine
 * offene Karte führt in den Chat mit ihrem Friend.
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
  const { open: openChat } = useOpenFriendChat();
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

  // Noch ladend → Platzhalter; geladen, aber ohne Snapshot → leere Karten.
  const pick = <T,>(value: (s: MonitorSnapshot) => T, empty: T): T | null =>
    snapshotPending ? null : snapshot ? value(snapshot) : empty;

  /** Was in der Karte steht, in der Reihenfolge, in der sie es zeigt. */
  const entries = (id: BriefingCardId): string[] => {
    switch (id) {
      case 'themen':
        return [...(snapshot?.topics ?? [])]
          .sort((a, b) => b.articleCount - a.articleCount)
          .map((t) => TOPIC_CONFIG[t.topic].name);
      case 'keywords':
        return [...(snapshot?.keywords ?? [])]
          .sort((a, b) => b.count - a.count)
          .map((k) => k.keyword);
      case 'trends':
        return [...(snapshot?.socialTrends ?? [])]
          .sort((a, b) => a.rank - b.rank)
          .map((t) => t.name);
      case 'wichtig':
        return news.important.items.map((item) => item.title);
      case 'gruene':
        return news.greens.items.map((item) => item.title);
      case 'landesverbaende':
        return news.landesverbaende?.items.map((item) => item.title) ?? [];
      default:
        return [];
    }
  };

  const ask = (id: BriefingCardId): BriefingAsk | null => {
    const friendId = CARD_FRIEND[id];
    if (open !== id || !friendId || !friends?.some((f) => f.id === friendId)) return null;
    const items = entries(id);
    if (items.length === 0) return null;
    return {
      label: friendId === 'social' ? 'Mit Soli posten' : 'Groala dazu fragen',
      onClick: () => openChat(friendId, cardDraft(id, items)),
    };
  };

  const state = (id: BriefingCardId) => ({
    id,
    heading: 'h3' as const,
    open: open === id,
    onToggle: () => {
      if (open !== id) greet(id);
      onToggle(id);
    },
    ask: ask(id),
  });

  const slot = (id: BriefingCardId, card: ReactNode) => (
    <PeekSlot
      ref={(el) => {
        cardRefs.current[id] = el;
      }}
      card={id}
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
                withLocale={withLocale}
              />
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
        {area('social', 2, (roomy) => (
          <>
            {slot(
              'keywords',
              <KeywordsCard
                state={state('keywords')}
                keywords={pick((s) => s.keywords, [])}
                collapsed={roomy ? 12 : 6}
              />
            )}
            {slot(
              'trends',
              <XTrendsCard
                state={state('trends')}
                trends={pick((s) => s.socialTrends, [])}
                collapsed={roomy ? 12 : 6}
                locale={locale}
              />
            )}
          </>
        ))}
      </div>
    </DashboardPage>
  );
}
