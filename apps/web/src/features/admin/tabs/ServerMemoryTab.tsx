import {
  type ServerMemoryPoint,
  type ServerMemoryRange,
  type ServerMemoryResponse,
  type ServerMemoryWorker,
} from '@gruenerator/contracts';
import { Skeleton } from '@gruenerator/ui';
import {
  type ChartConfig,
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  seriesDash,
} from '@gruenerator/ui/chart';
import { useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  XAxis,
  YAxis,
} from 'recharts';

import SegmentedControl from '../../settings/components/SegmentedControl';
import { AdminEmptyState, AdminPanel, AdminStat, AdminStatGrid } from '../components/adminUi';
import { useServerMemory } from '../hooks/useServerMemory';

const RANGES = [
  { value: '24h', label: '24 Stunden' },
  { value: '7d', label: '7 Tage' },
  { value: '14d', label: '14 Tage' },
] as const satisfies readonly { value: ServerMemoryRange; label: string }[];

const MINUTE = 60_000;
/** Mehr Sync-Namen füllen den Tooltip, ohne mehr zu sagen. */
const MAX_SYNC_NAMES = 3;

const chartConfig = {
  rss: { label: 'Gesamt', theme: { light: '#257de0', dark: '#338ced' } },
  heap: { label: 'Nach dem Aufräumen', theme: { light: '#f47230', dark: '#e76624' } },
} satisfies ChartConfig;

const gbFormat = new Intl.NumberFormat('de-DE', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const toGb = (mb: number | null) => (mb === null ? null : Math.round((mb / 1024) * 100) / 100);
const formatGb = (mb: number | null) => (mb === null ? '–' : `${gbFormat.format(mb / 1024)} GB`);

const dateTime = new Intl.DateTimeFormat('de-DE', { dateStyle: 'short', timeStyle: 'short' });
const timeOnly = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' });
const dayOnly = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit' });

function syncLabel(syncs: string[]): string {
  if (syncs.length === 0) return '';
  const rest = syncs.length - MAX_SYNC_NAMES;
  return `Sync: ${syncs.slice(0, MAX_SYNC_NAMES).join(', ')}${rest > 0 ? ` und ${rest} weitere` : ''}`;
}

/** Mitternacht jedes Tages, sonst steht dasselbe Datum mehrfach an der Achse. */
function dayTicks(from: number, to: number): number[] {
  const ticks: number[] = [];
  const day = new Date(from);
  day.setHours(24, 0, 0, 0);
  while (day.getTime() <= to) {
    ticks.push(day.getTime());
    day.setDate(day.getDate() + 1);
  }
  return ticks;
}

/** Aufeinanderfolgende Zeitschritte mit Sync als ein Band. */
function syncBands(points: ServerMemoryPoint[], stepMs: number) {
  const bands: { from: number; to: number }[] = [];
  for (const { t, syncs } of points) {
    if (syncs.length === 0) continue;
    const last = bands.at(-1);
    if (last && last.to === t) last.to = t + stepMs;
    else bands.push({ from: t, to: t + stepMs });
  }
  return bands;
}

function WorkerChart({
  worker,
  data,
  range,
  maxGb,
}: {
  worker: ServerMemoryWorker;
  data: ServerMemoryResponse;
  range: ServerMemoryRange;
  /** Gleiche Skala für alle Worker, sonst täuscht der Vergleich. */
  maxGb: number;
}) {
  const stepMs = data.stepMinutes * MINUTE;
  const rows = worker.points.map((p) => ({
    t: p.t,
    rss: toGb(p.rssMb),
    heap: toGb(p.heapAfterGcMb),
    syncs: p.syncs,
  }));
  const domain: [number, number] = [rows[0]?.t ?? data.from, data.to];

  return (
    <ChartContainer
      config={chartConfig}
      className="aspect-auto h-64 w-full"
      role="img"
      aria-label={`Speicherverlauf von Worker ${worker.slot}, Werte in der Tabelle darunter`}
    >
      <LineChart data={rows} margin={{ top: 8, right: 8 }}>
        <CartesianGrid vertical={false} />
        <XAxis
          dataKey="t"
          type="number"
          scale="time"
          domain={domain}
          {...(range === '24h' ? {} : { ticks: dayTicks(...domain) })}
          tickFormatter={(t: number) => (range === '24h' ? timeOnly : dayOnly).format(t)}
          tickLine={false}
          axisLine={false}
          minTickGap={48}
        />
        <YAxis domain={[0, maxGb]} unit=" GB" tickLine={false} axisLine={false} width={52} />
        {syncBands(worker.points, stepMs).map((band) => (
          <ReferenceArea
            key={band.from}
            x1={band.from}
            x2={Math.min(band.to, data.to)}
            fill="currentColor"
            fillOpacity={0.08}
          />
        ))}
        {worker.restarts.map((at) => (
          <ReferenceLine key={at} x={at} stroke="currentColor" strokeDasharray="4 3" />
        ))}
        <ChartTooltip
          content={
            <ChartTooltipContent
              className="min-w-52"
              indicator="line"
              labelFormatter={(_, payload) => {
                const row = payload[0]?.payload as (typeof rows)[number] | undefined;
                if (!row) return null;
                return [dateTime.format(row.t), syncLabel(row.syncs)].filter(Boolean).join(' · ');
              }}
            />
          }
        />
        <ChartLegend content={<ChartLegendContent />} />
        {(['rss', 'heap'] as const).map((key, i) => (
          <Line
            key={key}
            dataKey={key}
            type="linear"
            stroke={`var(--color-${key})`}
            strokeWidth={2}
            strokeDasharray={seriesDash(i)}
            dot={false}
            isAnimationActive={false}
          />
        ))}
      </LineChart>
    </ChartContainer>
  );
}

function WorkerTable({ worker }: { worker: ServerMemoryWorker }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="mt-sm text-sm" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer text-grey-600 dark:text-grey-400">
        Daten als Tabelle
      </summary>
      {open && (
        <div
          className="mt-xs max-h-80 overflow-auto"
          // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- keyboard users must be able to scroll it
          tabIndex={0}
          role="region"
          aria-label={`Werte von Worker ${worker.slot}`}
        >
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-grey-600 dark:text-grey-400">
                <th className="py-1 font-normal">Zeit</th>
                <th className="py-1 text-right font-normal">Gesamt</th>
                <th className="py-1 text-right font-normal">Nach dem Aufräumen</th>
                <th className="py-1 pl-md font-normal">Content-Sync</th>
              </tr>
            </thead>
            <tbody>
              {worker.points
                .filter((p) => p.rssMb !== null)
                .reverse()
                .map((p) => (
                  <tr key={p.t} className="border-t border-grey-200 dark:border-grey-800">
                    <td className="py-1 pr-sm tabular-nums">{dateTime.format(p.t)}</td>
                    <td className="py-1 text-right whitespace-nowrap tabular-nums">
                      {formatGb(p.rssMb)}
                    </td>
                    <td className="py-1 text-right whitespace-nowrap tabular-nums">
                      {formatGb(p.heapAfterGcMb)}
                    </td>
                    <td className="py-1 pl-md">{p.syncs.join(', ') || '–'}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}
    </details>
  );
}

function MemoryView({ data, range }: { data: ServerMemoryResponse; range: ServerMemoryRange }) {
  const { workers } = data;
  const current = workers.flatMap((w) => (w.currentRssMb === null ? [] : [w.currentRssMb]));
  const peakMb = Math.max(...workers.flatMap((w) => w.points.map((p) => p.rssMb ?? 0)));
  const restarts = workers.flatMap((w) => w.restarts);

  return (
    <>
      <AdminStatGrid>
        <AdminStat
          label="Alle Worker jetzt"
          value={current.length === 0 ? '–' : formatGb(current.reduce((a, b) => a + b, 0))}
          hint={`${current.length} ${current.length === 1 ? 'Worker meldet' : 'Worker melden'} sich`}
        />
        <AdminStat
          label="Höchster Wert eines Workers"
          value={formatGb(peakMb)}
          hint="Im Zeitraum"
        />
        <AdminStat
          label="Letzter Neustart"
          value={restarts.length === 0 ? '–' : dateTime.format(Math.max(...restarts))}
          hint={restarts.length === 0 ? 'Keiner im Zeitraum' : 'Deploy oder Absturz'}
        />
      </AdminStatGrid>

      <p className="m-0 max-w-[72ch] text-sm text-grey-600 dark:text-grey-400">
        Steigt „Nach dem Aufräumen“ über Tage, hält die API Daten fest, die sie nicht mehr braucht.
        Steigt nur „Gesamt“, liegt es an Speicher außerhalb von JavaScript, etwa bei Bildern. Graue
        Flächen: Auf diesem Worker lief ein Content-Sync. Senkrechte Linien: Neustart.
      </p>

      {workers.map((worker) => (
        <AdminPanel
          key={worker.slot}
          title={`Worker ${worker.slot}`}
          aside={
            <span className="tabular-nums">
              {worker.currentRssMb === null
                ? 'Meldet sich nicht mehr'
                : `Jetzt ${formatGb(worker.currentRssMb)}`}
            </span>
          }
        >
          <WorkerChart
            worker={worker}
            data={data}
            range={range}
            maxGb={Math.max(1, Math.ceil(peakMb / 1024))}
          />
          <WorkerTable worker={worker} />
        </AdminPanel>
      ))}
    </>
  );
}

export default function ServerMemoryTab() {
  const [range, setRange] = useState<ServerMemoryRange>('24h');
  const { data, isLoading, isError } = useServerMemory(range);

  return (
    <div className="flex flex-col gap-md">
      <div>
        <SegmentedControl
          value={range}
          onChange={setRange}
          options={[...RANGES]}
          aria-label="Zeitraum"
        />
      </div>
      {isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : isError || !data ? (
        <AdminEmptyState>Der Speicherverlauf konnte nicht geladen werden.</AdminEmptyState>
      ) : data.workers.length === 0 ? (
        <AdminEmptyState>
          Noch keine Messwerte. Die Worker melden sich einmal pro Minute.
        </AdminEmptyState>
      ) : (
        <MemoryView data={data} range={range} />
      )}
    </div>
  );
}
