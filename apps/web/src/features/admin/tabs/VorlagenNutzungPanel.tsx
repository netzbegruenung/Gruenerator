import { type VorlageNutzungArt, type VorlageNutzungItem } from '@gruenerator/contracts';
import { Skeleton } from '@gruenerator/ui';
import { useState } from 'react';

import { formatCount, formatDate } from '../../../utils/usageFormat';
import { AdminEmptyState, AdminPanel } from '../components/adminUi';
import { useVorlagenNutzung } from '../hooks/useAdminStats';

const ART_LABELS: Record<VorlageNutzungArt, string> = {
  sharepic: 'Sharepic-Vorlage',
  seite: 'Seite',
  canvas: 'Fertige Vorlage',
  print: 'Print',
  block: 'Block',
  folie: 'Folien-Stil',
  nutzer: 'Öffentliche Vorlage',
  privat: 'Nicht öffentlich',
};

const LOCALE_LABELS = { 'de-DE': 'DE', 'de-AT': 'AT' } as const;

/** Shown at first; the rest behind „Alle zeigen". */
const TOP = 25;

const CHIP =
  'rounded-full border border-grey-300 px-sm py-1 text-sm text-foreground hover:bg-grey-100 aria-pressed:border-foreground-heading aria-pressed:bg-grey-100 aria-pressed:font-medium dark:border-grey-700 dark:hover:bg-grey-800 dark:aria-pressed:bg-grey-800';

function itemName(item: VorlageNutzungItem): string {
  if (item.art === 'privat') return 'Eigene oder nicht öffentliche Vorlagen';
  if (item.titel) return item.titel;
  return item.art === 'nutzer' ? 'Nicht mehr öffentlich' : `${item.id} (nicht mehr im Katalog)`;
}

/**
 * Which Vorlagen are used, most used first. Counted anonymously when a
 * Vorlage is applied (schemas/vorlagenNutzung.ts); no person behind a count.
 */
export function VorlagenNutzungPanel({ from, to }: { from?: string; to?: string }) {
  const [art, setArt] = useState<VorlageNutzungArt | null>(null);
  const [showAll, setShowAll] = useState(false);
  const { data, isLoading, isError } = useVorlagenNutzung({ from, to });

  const items = data?.items ?? [];
  const totals = new Map<VorlageNutzungArt, number>();
  for (const item of items) totals.set(item.art, (totals.get(item.art) ?? 0) + item.count);
  const shown = art === null ? items : items.filter((item) => item.art === art);
  const visible = showAll ? shown : shown.slice(0, TOP);
  const total = items.reduce((sum, item) => sum + item.count, 0);

  return (
    <AdminPanel
      flush
      title="Vorlagen"
      description={
        data?.since
          ? `Wie oft jede Vorlage übernommen wurde, gezählt seit ${formatDate(data.since)} – ohne Personenbezug. Eigene und nicht öffentliche Vorlagen erscheinen nur als Summe. Der Länderfilter gilt hier nicht; „Land“ ist das der Vorlage.`
          : 'Wie oft jede Vorlage übernommen wurde, ohne Personenbezug. Noch wurde keine gezählt.'
      }
      aside={
        data && (
          <span className="text-grey-600 dark:text-grey-400">{formatCount(total)} Übernahmen</span>
        )
      }
    >
      {isLoading ? (
        <div className="flex flex-col gap-sm p-md">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-8 w-full" />
          ))}
        </div>
      ) : isError || !data ? (
        <div className="p-md">
          <AdminEmptyState>Die Vorlagen-Statistik konnte nicht geladen werden.</AdminEmptyState>
        </div>
      ) : items.length === 0 ? (
        <div className="p-md">
          <AdminEmptyState>In diesem Zeitraum wurde keine Vorlage übernommen.</AdminEmptyState>
        </div>
      ) : (
        <div className="flex flex-col gap-sm p-md">
          <ul className="m-0 flex list-none flex-wrap gap-xs p-0">
            <li>
              <button
                type="button"
                onClick={() => setArt(null)}
                aria-pressed={art === null}
                className={CHIP}
              >
                Alle · {formatCount(total)}
              </button>
            </li>
            {[...totals].map(([a, count]) => (
              <li key={a}>
                <button
                  type="button"
                  onClick={() => setArt(a)}
                  aria-pressed={art === a}
                  className={CHIP}
                >
                  {ART_LABELS[a]} · {formatCount(count)}
                </button>
              </li>
            ))}
          </ul>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-grey-600 dark:text-grey-400">
                <th className="py-1 font-normal">Vorlage</th>
                <th className="py-1 font-normal">Art</th>
                <th className="py-1 font-normal">Land</th>
                <th className="py-1 text-right font-normal">Übernahmen</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((item) => (
                <tr
                  key={`${item.art}:${item.id}`}
                  className="border-t border-grey-200 dark:border-grey-800"
                >
                  <td className="py-1 pr-sm">{itemName(item)}</td>
                  <td className="py-1 pr-sm">{ART_LABELS[item.art]}</td>
                  <td className="py-1 pr-sm">{item.locale ? LOCALE_LABELS[item.locale] : '–'}</td>
                  <td className="py-1 text-right tabular-nums">{formatCount(item.count)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {shown.length > TOP && (
            <button
              type="button"
              onClick={() => setShowAll((s) => !s)}
              className="self-start text-sm font-medium text-primary-700 underline-offset-2 hover:underline dark:text-primary-300"
            >
              {showAll ? `Nur die ersten ${TOP} zeigen` : `Alle ${shown.length} zeigen`}
            </button>
          )}
        </div>
      )}
    </AdminPanel>
  );
}
