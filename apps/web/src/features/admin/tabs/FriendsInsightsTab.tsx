import {
  FRIEND_LANDESVERBAND_LABELS,
  type FriendInsightsLocale,
  type FriendInsightsQuery,
  type FriendReactionRate,
  type FriendSuggestionKind,
  friendLandesverbandSchema,
} from '@gruenerator/contracts';
import {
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
} from '@gruenerator/ui';
import { useId, useState } from 'react';

import { TOPIC_CONFIG } from '../../monitor/topicConfig';
import { AdminEmptyState, AdminPanel } from '../components/adminUi';
import { useFriendInsights } from '../hooks/useFriendInsights';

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

export default function FriendsInsightsTab() {
  const [query, setQuery] = useState<FriendInsightsQuery>({
    locale: 'de-DE',
    days: 60,
  });
  const { data, isPending, isError } = useFriendInsights(query);

  return (
    <div className="flex flex-col gap-lg">
      <InsightsFilters query={query} onChange={setQuery} />
      <AdminPanel title="Reaktionen auf Vorschläge" flush>
        {isPending ? (
          <Skeleton className="h-32 w-full" />
        ) : isError || !data ? (
          <AdminEmptyState>Die Auswertung konnte nicht geladen werden.</AdminEmptyState>
        ) : (
          <ReactionRatesTable rows={data.rows} />
        )}
      </AdminPanel>
    </div>
  );
}
