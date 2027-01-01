import {
  type MonitorKeywordEntry,
  type MonitorLocale,
  type SocialTrend,
  type TopicScore,
} from '@gruenerator/contracts';
import { cn } from '@gruenerator/ui';
import { useEffect, useRef } from 'react';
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

/**
 * Mit `fit` gibt im breiten Raster die große Karte daneben die Höhe vor: Die Liste
 * füllt, was übrig bleibt, und zeigt so viele Einträge, wie hineinpassen. Schmal
 * bleibt es bei der festen Anzahl. `min` Einträge haben immer Platz (`min-h-*`).
 */
const FIT_BODY = '@min-[976px]/friend:relative @min-[976px]/friend:flex-1';
const FIT_LIST =
  '@min-[976px]/friend:absolute @min-[976px]/friend:inset-0 @min-[976px]/friend:content-start';
const fitItem = (i: number, collapsed: number, min: number) =>
  cn(
    i >= collapsed && '@max-[976px]/friend:hidden',
    // Bis gemessen ist, was passt.
    i >= min && '@min-[976px]/friend:invisible'
  );

/**
 * Blendet Zeilen aus, die nicht ganz in die Liste passen, auch für Tastatur und
 * Vorlesen. Ausgeblendete behalten ihren Platz und kommen wieder, sobald er reicht.
 */
function useFittingRows(active: boolean, entries: readonly unknown[] | null) {
  const ref = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const list = ref.current;
    if (!active || !list || typeof IntersectionObserver === 'undefined') return;
    const rows = [...list.children] as HTMLElement[];
    const observer = new IntersectionObserver(
      (entries) => {
        for (const { target, intersectionRatio } of entries) {
          (target as HTMLElement).style.visibility =
            intersectionRatio >= 0.95 ? 'visible' : 'hidden';
        }
      },
      { root: list, threshold: 0.95 }
    );
    rows.forEach((row) => observer.observe(row));
    return () => {
      observer.disconnect();
      rows.forEach((row) => row.style.removeProperty('visibility'));
    };
  }, [active, entries]);
  return ref;
}

/** Themen nach Artikelanzahl, mit grauen Balken; offen alle und mit Zahl. */
export function ThemenCard({
  state,
  topics,
  collapsed = 5,
  fit = false,
  withLocale,
}: {
  state: BriefingCardState;
  topics: TopicScore[] | null;
  collapsed?: number;
  fit?: boolean;
  withLocale: (path: string) => string;
}) {
  const sorted = [...(topics ?? [])].sort((a, b) => b.articleCount - a.articleCount);
  const fitting = fit && !state.open;
  const shown = state.open || fitting ? sorted : sorted.slice(0, collapsed);
  const listRef = useFittingRows(fitting, topics);
  const max = sorted[0]?.articleCount || 1;

  return (
    <BriefingCard
      state={state}
      title="Themen"
      busy={topics === null}
      bodyClassName={cn(fitting && topics?.length && [FIT_BODY, '@min-[976px]/friend:min-h-24'])}
    >
      {topics === null ? (
        <RowsSkeleton />
      ) : shown.length === 0 ? (
        <p className={cn('m-0', DASH_MUTED)}>Gerade keine Themen.</p>
      ) : (
        <ul
          ref={listRef}
          className={cn('m-0 flex list-none flex-col gap-3 p-0', fitting && FIT_LIST)}
        >
          {shown.map((t, i) => (
            <li
              key={t.topic}
              className={cn(
                'grid shrink-0 items-center gap-3.5',
                fitting && fitItem(i, collapsed, 3),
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
  fit = false,
}: {
  state: BriefingCardState;
  keywords: MonitorKeywordEntry[] | null;
  collapsed?: number;
  fit?: boolean;
}) {
  const sorted = [...(keywords ?? [])].sort((a, b) => b.count - a.count);
  const fitting = fit && !state.open;
  const shown = sorted.slice(0, state.open || fitting ? 30 : collapsed);
  const listRef = useFittingRows(fitting, keywords);

  return (
    <BriefingCard
      state={state}
      title="Keywords"
      busy={keywords === null}
      bodyClassName={cn(fitting && keywords?.length && [FIT_BODY, '@min-[976px]/friend:min-h-15'])}
    >
      {keywords === null ? (
        <WordsSkeleton />
      ) : shown.length === 0 ? (
        <p className={cn('m-0', DASH_MUTED)}>Gerade keine Keywords.</p>
      ) : (
        <ul ref={listRef} className={cn(WORDS, fitting && FIT_LIST)}>
          {shown.map((k, i) => (
            <li
              key={k.keyword}
              className={cn('[overflow-wrap:anywhere]', fitting && fitItem(i, collapsed, 4))}
            >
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
  fit = false,
  locale,
}: {
  state: BriefingCardState;
  trends: SocialTrend[] | null;
  collapsed: number;
  fit?: boolean;
  locale: MonitorLocale;
}) {
  const sorted = [...(trends ?? [])].sort((a, b) => a.rank - b.rank);
  const fitting = fit && !state.open;
  const shown = sorted.slice(0, state.open || fitting ? 30 : collapsed);
  const listRef = useFittingRows(fitting, trends);

  return (
    <BriefingCard
      state={state}
      title="X-Trends"
      busy={trends === null}
      bodyClassName={cn(fitting && trends?.length && [FIT_BODY, '@min-[976px]/friend:min-h-15'])}
    >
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
          ref={listRef}
          className={cn(WORDS, fitting && FIT_LIST)}
        >
          {shown.map((t, i) => (
            <li key={`${t.rank}-${t.name}`} className={cn(fitting && fitItem(i, collapsed, 4))}>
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
