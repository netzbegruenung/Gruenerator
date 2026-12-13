import {
  FRIEND_LANDESVERBAND_LABELS,
  type FriendInsightsLocale,
  type FriendInsightsQuery,
  type FriendReactionRate,
  type FriendSharepicItem,
  type FriendSharepicTrendDimension,
  type FriendSuggestionKind,
  friendLandesverbandSchema,
  topicCategorySchema,
  type TopicCategory,
} from '@gruenerator/contracts';
import {
  Badge,
  Button,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@gruenerator/ui';
import { useId, useState } from 'react';

import { TOPIC_CONFIG } from '../../monitor/topicConfig';
import { AdminEmptyState, AdminPanel } from '../components/adminUi';
import { FriendSharepicPreview } from '../components/FriendSharepicPreview';
import { useFriendInsights } from '../hooks/useFriendInsights';
import { useFriendSharepics, useFriendSharepicTrends } from '../hooks/useFriendSharepics';

const LOCALE_LABELS: Record<FriendInsightsLocale, string> = {
  'de-DE': 'Deutschland',
  'de-AT': 'Österreich',
};

const DAY_OPTIONS = [30, 60, 90] as const;

const KIND_LABELS: Record<FriendSuggestionKind, string> = {
  jahrestag: 'Jahrestag',
  landesverband: 'Landesverband',
  bund: 'Bund',
};

/** Der Landesverband-Filter kennt nur die Codes aus `friend_runs`; `none` ist keiner. */
const LANDESVERBAND_CODES = friendLandesverbandSchema.options.filter((c) => c !== 'none');
const ALL = 'all';

type LandesverbandCode = NonNullable<FriendInsightsQuery['landesverband']>;

/** `landesverband` fehlt in der Anfrage, wenn „Alle" gewählt ist. */
function withLandesverband(
  query: FriendInsightsQuery,
  landesverband: LandesverbandCode | null
): FriendInsightsQuery {
  const { landesverband: _previous, ...rest } = query;
  return landesverband ? { ...rest, landesverband } : rest;
}

function percent(part: number, total: number): string {
  return total > 0 ? `${Math.round((part / total) * 100)} %` : '–';
}

/** Filterleiste; Land, Landesverband und Zeitraum teilen sich alle Reiter dieser Auswertung. */
function InsightsFilters({
  query,
  onChange,
}: {
  query: FriendInsightsQuery;
  onChange: (next: FriendInsightsQuery) => void;
}) {
  const ids = [useId(), useId(), useId()];
  // Landesverbände gibt es nur in Deutschland; für Österreich bleibt „Alle".
  const lvDisabled = query.locale === 'de-AT';
  return (
    <div className="flex flex-wrap items-center gap-md">
      <div className="flex items-center gap-xs">
        <label htmlFor={ids[0]} className="text-sm text-grey-600 dark:text-grey-400">
          Land
        </label>
        <Select
          value={query.locale}
          onValueChange={(v) =>
            onChange({
              ...withLandesverband(query, v === 'de-AT' ? null : (query.landesverband ?? null)),
              locale: v as FriendInsightsLocale,
            })
          }
        >
          <SelectTrigger id={ids[0]} className="w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(LOCALE_LABELS) as FriendInsightsLocale[]).map((l) => (
              <SelectItem key={l} value={l}>
                {LOCALE_LABELS[l]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex items-center gap-xs">
        <label htmlFor={ids[1]} className="text-sm text-grey-600 dark:text-grey-400">
          Landesverband
        </label>
        <Select
          value={query.landesverband ?? ALL}
          disabled={lvDisabled}
          onValueChange={(v) =>
            onChange(withLandesverband(query, v === ALL ? null : (v as LandesverbandCode)))
          }
        >
          <SelectTrigger id={ids[1]} className="w-56">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>
              {query.locale === 'de-AT' ? 'Alle (österreichweit)' : 'Alle (bundesweit)'}
            </SelectItem>
            {LANDESVERBAND_CODES.map((code) => (
              <SelectItem key={code} value={code}>
                {FRIEND_LANDESVERBAND_LABELS[code]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex items-center gap-xs">
        <label htmlFor={ids[2]} className="text-sm text-grey-600 dark:text-grey-400">
          Zeitraum
        </label>
        <Select
          value={String(query.days)}
          onValueChange={(v) =>
            onChange({ ...query, days: Number(v) as FriendInsightsQuery['days'] })
          }
        >
          <SelectTrigger id={ids[2]} className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {DAY_OPTIONS.map((d) => (
              <SelectItem key={d} value={String(d)}>
                {d} Tage
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}

function ReactionRatesTable({ rows }: { rows: FriendReactionRate[] }) {
  if (rows.length === 0) {
    return (
      <AdminEmptyState>Noch zu wenig Daten — Zeilen erscheinen ab 5 Personen.</AdminEmptyState>
    );
  }
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Art</TableHead>
          <TableHead>Thema</TableHead>
          <TableHead className="text-right">Vorschläge</TableHead>
          <TableHead className="text-right">Personen</TableHead>
          <TableHead className="text-right">Reaktion</TableHead>
          <TableHead className="text-right">abgelehnt</TableHead>
          <TableHead className="text-right">gepostet</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((r) => (
          <TableRow key={`${r.kind}|${r.topic ?? ''}`}>
            <TableCell className="font-medium">{KIND_LABELS[r.kind]}</TableCell>
            <TableCell>{r.topic ? TOPIC_CONFIG[r.topic].name : 'ohne Thema'}</TableCell>
            <TableCell className="text-right tabular-nums">{r.suggestions}</TableCell>
            <TableCell className="text-right tabular-nums">{r.people}</TableCell>
            <TableCell className="text-right tabular-nums">
              {percent(r.reacted, r.suggestions)}
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {percent(r.rejected, r.suggestions)}
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {percent(r.posted, r.suggestions)}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

const STAGE_LABELS: Record<FriendSharepicItem['stage'], string> = {
  0: 'keine Reaktion',
  1: 'eingegangen',
  2: 'genutzt',
  3: 'gepostet',
};

const DIMENSION_LABELS: Record<FriendSharepicTrendDimension, string> = {
  topic: 'Thema',
  format: 'Größe',
  background_kind: 'Hintergrund',
  item_type: 'Baustein',
  slide_count: 'Folienzahl',
};

const DAY_FORMAT = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short' });

/** Anzeigename eines Trendwerts; `ohne`/`standard` sind die Platzhalter der API für „nicht gesetzt". */
function trendLabel(dimension: FriendSharepicTrendDimension, value: string): string {
  if (dimension === 'topic') return value === 'ohne' ? 'Ohne Thema' : topicName(value);
  if (dimension === 'format' && value === 'standard') return 'Standard';
  return value;
}

function topicName(topic: string): string {
  return topic in TOPIC_CONFIG ? TOPIC_CONFIG[topic as keyof typeof TOPIC_CONFIG].name : topic;
}

/** Textkarte, solange das Bild nicht da ist (oder nicht zu zeichnen war). */
function SharepicTextCard({ item }: { item: FriendSharepicItem }) {
  const text = item.variant.altText ?? 'Keine Vorschau verfügbar.';
  return (
    <div className="flex aspect-[4/5] items-center justify-center rounded-lg bg-background-alt p-md text-center text-sm font-medium text-foreground-heading">
      {text}
    </div>
  );
}

function SharepicGallery({ query }: { query: FriendInsightsQuery }) {
  const [topic, setTopic] = useState<TopicCategory | null>(null);
  const topicId = useId();
  const { data, isPending, isError, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useFriendSharepics(topic ? { ...query, topic } : query);
  const items = data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <AdminPanel
      title="Entworfene Sharepics"
      aside={
        <div className="flex items-center gap-xs">
          <label htmlFor={topicId} className="text-sm text-grey-600 dark:text-grey-400">
            Thema
          </label>
          <Select
            value={topic ?? ALL}
            onValueChange={(v) => setTopic(v === ALL ? null : (v as TopicCategory))}
          >
            <SelectTrigger id={topicId} className="w-52">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Alle Themen</SelectItem>
              {topicCategorySchema.options.map((t) => (
                <SelectItem key={t} value={t}>
                  {TOPIC_CONFIG[t].name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      }
    >
      {isPending ? (
        <Skeleton className="h-32 w-full" />
      ) : isError ? (
        <AdminEmptyState>Die Sharepics konnten nicht geladen werden.</AdminEmptyState>
      ) : items.length === 0 ? (
        <AdminEmptyState>Noch keine Sharepics.</AdminEmptyState>
      ) : (
        <div className="flex flex-col gap-md">
          <ul className="m-0 grid list-none grid-cols-2 gap-md p-0 md:grid-cols-3 lg:grid-cols-4">
            {items.map((item) => (
              <li key={item.variantId} className="flex flex-col gap-xs">
                <FriendSharepicPreview
                  variant={item.variant}
                  fallback={<SharepicTextCard item={item} />}
                />
                <p className="m-0 text-xs text-grey-600 dark:text-grey-400">
                  {DAY_FORMAT.format(new Date(item.createdAt))}
                  {' · '}
                  {item.topic ? topicName(item.topic) : 'ohne Thema'}
                  {' · '}
                  {item.landesverband
                    ? FRIEND_LANDESVERBAND_LABELS[
                        item.landesverband as keyof typeof FRIEND_LANDESVERBAND_LABELS
                      ]
                    : 'bundesweit'}
                </p>
                <Badge className="w-fit">{STAGE_LABELS[item.stage]}</Badge>
              </li>
            ))}
          </ul>
          {hasNextPage && (
            <Button
              variant="outline"
              className="self-center"
              disabled={isFetchingNextPage}
              onClick={() => void fetchNextPage()}
            >
              Mehr laden
            </Button>
          )}
        </div>
      )}
    </AdminPanel>
  );
}

function SharepicTrends({ query }: { query: FriendInsightsQuery }) {
  const [dimension, setDimension] = useState<FriendSharepicTrendDimension>('topic');
  const id = useId();
  const { data, isPending, isError } = useFriendSharepicTrends({ ...query, dimension });

  return (
    <AdminPanel
      title="Trends"
      aside={
        <div className="flex items-center gap-xs">
          <label htmlFor={id} className="text-sm text-grey-600 dark:text-grey-400">
            Trend nach
          </label>
          <Select value={dimension} onValueChange={(v) => setDimension(v as typeof dimension)}>
            <SelectTrigger id={id} className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(DIMENSION_LABELS) as FriendSharepicTrendDimension[]).map((d) => (
                <SelectItem key={d} value={d}>
                  {DIMENSION_LABELS[d]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      }
      flush
    >
      {isPending ? (
        <Skeleton className="h-32 w-full" />
      ) : isError || !data ? (
        <AdminEmptyState>Die Trends konnten nicht geladen werden.</AdminEmptyState>
      ) : data.rows.length === 0 ? (
        <AdminEmptyState>
          Noch zu wenig Daten — Zeilen erscheinen ab 5 Personen je Woche.
        </AdminEmptyState>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Woche</TableHead>
              <TableHead>{DIMENSION_LABELS[dimension]}</TableHead>
              <TableHead className="text-right">Entwürfe</TableHead>
              <TableHead className="text-right">Reaktion</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.rows.map((r) => (
              <TableRow key={`${r.week}|${r.value}`}>
                <TableCell>{DAY_FORMAT.format(new Date(r.week))}</TableCell>
                <TableCell className="font-medium">{trendLabel(dimension, r.value)}</TableCell>
                <TableCell className="text-right tabular-nums">{r.drafts}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {Math.round(r.reactionRate * 100)} %
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </AdminPanel>
  );
}

export default function FriendsInsightsTab() {
  const [query, setQuery] = useState<FriendInsightsQuery>({
    locale: 'de-DE',
    days: 60,
  });
  const { data, isPending, isError } = useFriendInsights(query);

  return (
    <div className="flex flex-col gap-lg">
      <InsightsFilters query={query} onChange={setQuery} />
      <Tabs defaultValue="rates">
        <TabsList>
          <TabsTrigger value="rates">Quoten</TabsTrigger>
          <TabsTrigger value="sharepics">Sharepics</TabsTrigger>
        </TabsList>
        <TabsContent value="rates">
          <AdminPanel title="Reaktionen auf Vorschläge" flush>
            {isPending ? (
              <Skeleton className="h-32 w-full" />
            ) : isError || !data ? (
              <AdminEmptyState>Die Auswertung konnte nicht geladen werden.</AdminEmptyState>
            ) : (
              <ReactionRatesTable rows={data.rows} />
            )}
          </AdminPanel>
        </TabsContent>
        <TabsContent value="sharepics" className="flex flex-col gap-lg">
          <SharepicGallery query={query} />
          <SharepicTrends query={query} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
