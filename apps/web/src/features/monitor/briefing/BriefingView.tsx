import { type MonitorLocale, type MonitorSnapshot } from '@gruenerator/contracts';
import { useFriends } from '@gruenerator/shared/hooks';
import { type ReactNode, useRef, useState } from 'react';

import { TOPIC_CONFIG } from '../topicConfig';

import { type BriefingAsk, BriefingRow, type BriefingCardId } from './BriefingCard';
import { NewsCard } from './NewsCard';
import { KeywordsCard, ThemenCard, XTrendsCard } from './SignalCards';
import { type BriefingNews } from './useBriefingNews';

import { DashboardPage } from '@/components/dashboard/DashboardPage';
import { cardDraft } from '@/features/friends/cardDrafts';
import { FriendsTitle } from '@/features/friends/FriendsTitle';
import { FriendTiles } from '@/features/friends/FriendTiles';
import { PeekSlot } from '@/features/friends/PeekSlot';
import { ThemeSwitch } from '@/features/friends/ThemeSwitch';
import { CARD_FRIEND, useFriendMotion } from '@/features/friends/useFriendMotion';
import { useOpenFriendChat } from '@/features/friends/useOpenFriendChat';

const SIGNAL_CARDS = ['themen', 'keywords', 'trends'] as const;
const NEWS_CARDS = ['wichtig', 'gruene', 'landesverbaende'] as const;

/** Eingeklappt zwei Meldungen: So passen Kacheln und beide Reihen auf einen Blick. */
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
 * /friends: oben die Kacheln von Groala und Soli, darunter die Lage des Tages in
 * zwei Reihen Karten. Eine offene Karte führt zu dem Friend, der dazu etwas weiß.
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
  const [adjusting, setAdjusting] = useState(false);
  const tilesRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<Partial<Record<BriefingCardId, HTMLElement | null>>>({});
  const awake = (id: string) => friends?.some((f) => f.id === id && f.proactive) ?? false;
  const { gesture, peek, dismissPeek, greet } = useFriendMotion({
    on: { assistenz: awake('assistenz'), social: awake('social') },
    paused: adjusting,
    tilesRef,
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

  const inRow = (ids: readonly BriefingCardId[]) => open !== null && ids.includes(open);

  return (
    <DashboardPage neutral aria-busy={snapshotPending}>
      <header className="flex items-start justify-between gap-5">
        <FriendsTitle />
        <ThemeSwitch className="shrink-0 min-[761px]:mt-3" />
      </header>

      <FriendTiles ref={tilesRef} gesture={gesture} onOpenChange={setAdjusting} />

      <div className="flex flex-col gap-4">
        <BriefingRow
          hasOpen={inRow(SIGNAL_CARDS)}
          className="min-[1101px]:[&_.dash-card]:min-h-[322px]"
        >
          {slot(
            'themen',
            <ThemenCard
              state={state('themen')}
              topics={pick((s) => s.topics, [])}
              withLocale={withLocale}
            />
          )}
          {slot(
            'keywords',
            <KeywordsCard state={state('keywords')} keywords={pick((s) => s.keywords, [])} />
          )}
          {slot(
            'trends',
            <XTrendsCard
              state={state('trends')}
              trends={pick((s) => s.socialTrends, [])}
              keywords={snapshot?.keywords ?? []}
              greensTitles={news.greensArticles.map((a) => a.title)}
              locale={locale}
            />
          )}
        </BriefingRow>

        <BriefingRow
          hasOpen={inRow(NEWS_CARDS)}
          className="min-[1101px]:[&_.dash-card]:min-h-[405px]"
        >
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
        </BriefingRow>
      </div>
    </DashboardPage>
  );
}
