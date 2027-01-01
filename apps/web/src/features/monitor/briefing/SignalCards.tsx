import {
  type MonitorKeywordEntry,
  type MonitorLocale,
  type SocialTrend,
  type TopicScore,
} from '@gruenerator/contracts';
import { cn } from '@gruenerator/ui';
import { Link } from 'react-router-dom';

import { TOPIC_CONFIG } from '../topicConfig';

import { BriefingCard, type BriefingCardState } from './BriefingCard';

import { Bone } from '@/components/dashboard/Bone';
import { DASH_FOCUS, DASH_MUTED } from '@/components/dashboard/dashboardStyles';

// Die drei Signal-Karten: Themen bei Groala, Keywords und X-Trends bei Soli. Alle
// lesen aus dem Monitor-Snapshot; `null` heißt: der Snapshot lädt noch.

// inline-block + py/-my: 24 px hohe Zielfläche (WCAG 2.5.8), ohne die Zeile zu verschieben.
const INLINE_LINK = cn(
  'inline-block rounded-sm py-0.5 -my-0.5 text-inherit no-underline hover:underline',
  DASH_FOCUS
);

/** Kurze Wörter in Spalten, für Keywords und X-Trends. */
const WORDS =
  'm-0 grid list-none grid-cols-[repeat(auto-fill,minmax(min(100%,112px),1fr))] gap-x-4 gap-y-3 p-0';

/** Themen nach Artikelanzahl, mit grauen Balken; offen alle und mit Zahl. */
export function ThemenCard({
  state,
  topics,
  collapsed = 5,
  withLocale,
}: {
  state: BriefingCardState;
  topics: TopicScore[] | null;
  collapsed?: number;
  withLocale: (path: string) => string;
}) {
  const sorted = [...(topics ?? [])].sort((a, b) => b.articleCount - a.articleCount);
  const shown = state.open ? sorted : sorted.slice(0, collapsed);
  const max = sorted[0]?.articleCount || 1;

  return (
    <BriefingCard state={state} title="Themen" busy={topics === null}>
      {topics === null ? (
        <RowsSkeleton />
      ) : shown.length === 0 ? (
        <p className={cn('m-0', DASH_MUTED)}>Gerade keine Themen.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {shown.map((t) => (
            <li
              key={t.topic}
              className={cn(
                'grid items-center gap-3.5',
                state.open
                  ? 'grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_auto]'
                  : 'grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]'
              )}
            >
              <Link to={withLocale(`/themen/${t.topic}`)} className={INLINE_LINK}>
                {TOPIC_CONFIG[t.topic].name}
                <span className="sr-only">, {t.articleCount} Artikel</span>
              </Link>
              <span aria-hidden className="h-1.5 rounded-full bg-border">
                <span
                  className="block h-full rounded-full bg-muted-foreground"
                  style={{ width: `${Math.round((t.articleCount / max) * 100)}%` }}
                />
              </span>
              {state.open && (
                <span aria-hidden className={cn('min-w-[62px] text-right text-sm', DASH_MUTED)}>
                  {t.articleCount} Artikel
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </BriefingCard>
  );
}

/** Die häufigsten Begriffe, häufigste zuerst; offen dreißig. */
export function KeywordsCard({
  state,
  keywords,
  collapsed = 12,
}: {
  state: BriefingCardState;
  keywords: MonitorKeywordEntry[] | null;
  collapsed?: number;
}) {
  const sorted = [...(keywords ?? [])].sort((a, b) => b.count - a.count);
  const shown = sorted.slice(0, state.open ? 30 : collapsed);

  return (
    <BriefingCard state={state} title="Keywords" busy={keywords === null}>
      {keywords === null ? (
        <WordsSkeleton />
      ) : shown.length === 0 ? (
        <p className={cn('m-0', DASH_MUTED)}>Gerade keine Keywords.</p>
      ) : (
        <ul className={WORDS}>
          {shown.map((k) => (
            <li key={k.keyword} className="[overflow-wrap:anywhere]">
              {k.keyword}
            </li>
          ))}
        </ul>
      )}
    </BriefingCard>
  );
}

/** X-Trends nach Platzierung; offen dreißig. */
export function XTrendsCard({
  state,
  trends,
  collapsed,
  locale,
}: {
  state: BriefingCardState;
  trends: SocialTrend[] | null;
  collapsed: number;
  locale: MonitorLocale;
}) {
  const sorted = [...(trends ?? [])].sort((a, b) => a.rank - b.rank);
  const shown = sorted.slice(0, state.open ? 30 : collapsed);

  return (
    <BriefingCard state={state} title="X-Trends" busy={trends === null}>
      {trends === null ? (
        <WordsSkeleton />
      ) : shown.length === 0 ? (
        // trends24.in sperrt den Produktionsserver zeitweise aus (#4070).
        <p className={cn('m-0', DASH_MUTED)}>
          Gerade keine Trends. Sie werden stündlich aktualisiert.
        </p>
      ) : (
        <ul
          aria-label={`Trends in ${locale === 'at' ? 'Österreich' : 'Deutschland'}`}
          className={WORDS}
        >
          {shown.map((t) => (
            <li key={`${t.rank}-${t.name}`}>
              <a
                href={t.url}
                target="_blank"
                rel="noopener noreferrer"
                className={cn('[overflow-wrap:anywhere]', INLINE_LINK)}
              >
                {t.name}
              </a>
            </li>
          ))}
        </ul>
      )}
    </BriefingCard>
  );
}

function RowsSkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-3">
      {['w-full', 'w-3/5', 'w-[45%]', 'w-1/3', 'w-1/4'].map((w) => (
        <div
          key={w}
          className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] items-center gap-3.5"
        >
          <Bone className="h-4 w-28" />
          <Bone className={cn('h-1.5', w)} />
        </div>
      ))}
    </div>
  );
}

function WordsSkeleton() {
  return (
    <div aria-hidden className={WORDS}>
      {['w-24', 'w-20', 'w-14', 'w-28', 'w-16', 'w-[72px]'].map((w) => (
        <Bone key={w} className={cn('h-4 max-w-full', w)} />
      ))}
    </div>
  );
}
