import {
  type RenderBenchmarkDuration,
  type RenderBenchmarkJob,
  type RenderBenchmarkListResponse,
  type RenderBenchmarkPhase,
  type RenderBenchmarkStartBody,
  type RenderBenchmarkWorkers,
} from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { Button, Label, useAnnouncement } from '@gruenerator/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';

import { AdminEmptyState, AdminPanel, AdminStat, AdminStatGrid } from '../components/adminUi';

const LIST_KEY = ['admin-render-benchmark'] as const;
const POLL_MS = 2000;

const PHASE_LABELS: Record<RenderBenchmarkPhase, string> = {
  compile: 'Kompilieren',
  extract: 'Videoframes auslesen',
  audio: 'Audio',
  probe: 'Prüfen',
  setup: 'Setup',
  capture: 'Aufnahme',
  encode: 'Kodieren',
  assemble: 'Zusammensetzen',
};

const STATUS_LABELS: Record<RenderBenchmarkJob['status'], string> = {
  queued: 'Wartet',
  running: 'Läuft',
  completed: 'Fertig',
  failed: 'Fehlgeschlagen',
};

const DURATIONS: readonly RenderBenchmarkDuration[] = [15, 60];
const WORKERS: readonly RenderBenchmarkWorkers[] = ['auto', 1, 2, 4, 8];

const selectCls =
  'h-11 w-full rounded-sm border-0 bg-input-bg px-sm text-sm text-input-text outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50';

const seconds = (value: number) =>
  `${value.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} s`;

const gigabytes = (bytes: number) =>
  `${(bytes / 1e9).toLocaleString('de-DE', { maximumFractionDigits: 1 })} GB`;

const isActive = (job: RenderBenchmarkJob) => job.status === 'queued' || job.status === 'running';

function hardwareLine(job: RenderBenchmarkJob): string {
  const hw = job.hardware;
  if (!hw) return '–';
  const cpus = hw.cpuQuota ?? hw.cpus;
  const mem = hw.memLimitBytes ?? hw.memBytes;
  const gpu =
    hw.gpu === 'hardware' ? 'mit GPU' : hw.gpu === 'software' ? 'ohne GPU' : 'GPU unbekannt';
  return `${cpus.toLocaleString('de-DE')} CPUs · ${gigabytes(mem)} · ${gpu}`;
}

function useBenchmarks() {
  return useQuery<RenderBenchmarkListResponse>({
    queryKey: LIST_KEY,
    queryFn: async () => {
      const result = await getContractsClient().adminRenderBenchmark.list();
      if (result.status !== 200) throw new Error('Benchmarks konnten nicht geladen werden.');
      return result.body;
    },
    refetchInterval: (query) => (query.state.data?.jobs.some(isActive) ? POLL_MS : false),
  });
}

function useStartBenchmark() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: RenderBenchmarkStartBody) => {
      const result = await getContractsClient().adminRenderBenchmark.start({ body });
      if (result.status === 200) return result.body;
      if (result.status === 409 || result.status === 503) throw new Error(result.body.message);
      throw new Error('Benchmark konnte nicht gestartet werden.');
    },
    onSettled: () => qc.invalidateQueries({ queryKey: LIST_KEY }),
  });
}

function Progress({ job }: { job: RenderBenchmarkJob }) {
  return (
    <div className="flex flex-col gap-xs">
      <div className="flex justify-between text-sm">
        <span>
          {STATUS_LABELS[job.status]} · {job.durationSeconds} s Reel
        </span>
        <span className="tabular-nums">{job.progressPct} %</span>
      </div>
      <div
        role="progressbar"
        aria-label="Fortschritt des Benchmarks"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={job.progressPct}
        className="h-2 overflow-hidden rounded-full bg-grey-200 dark:bg-grey-800"
      >
        <div className="h-full bg-primary-600" style={{ width: `${job.progressPct}%` }} />
      </div>
    </div>
  );
}

function LastRun({ job }: { job: RenderBenchmarkJob }) {
  return (
    <div className="flex flex-col gap-md">
      <AdminStatGrid>
        <AdminStat
          label="Gesamtzeit"
          value={job.totalSeconds === null ? '–' : seconds(job.totalSeconds)}
          hint={`${job.durationSeconds} s Reel`}
        />
        <AdminStat label="Server" value={hardwareLine(job)} />
      </AdminStatGrid>
      {job.status === 'failed' && job.error && (
        <pre className="m-0 max-h-60 overflow-auto rounded-sm bg-grey-100 p-sm text-xs dark:bg-grey-900">
          {job.error}
        </pre>
      )}
      {job.phases.length > 0 && (
        <table aria-label="Phasen des letzten Laufs" className="w-full text-sm">
          <thead>
            <tr className="text-left text-grey-600 dark:text-grey-400">
              <th className="py-1 font-normal">Phase</th>
              <th className="py-1 text-right font-normal">Dauer</th>
            </tr>
          </thead>
          <tbody>
            {job.phases.map((p) => (
              <tr key={p.phase} className="border-t border-grey-200 dark:border-grey-800">
                <td className="py-1">{PHASE_LABELS[p.phase]}</td>
                <td className="py-1 text-right tabular-nums">{seconds(p.seconds)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

export default function RenderBenchmarkView() {
  const { data, isLoading, error } = useBenchmarks();
  const start = useStartBenchmark();
  useAnnouncement(start.error?.message ?? '', 'assertive');
  const [duration, setDuration] = useState<RenderBenchmarkDuration>(15);
  const [workers, setWorkers] = useState<RenderBenchmarkWorkers>('auto');
  const durationId = useId();
  const workersId = useId();

  if (isLoading) return <AdminEmptyState>Lädt …</AdminEmptyState>;
  if (error || !data)
    return <AdminEmptyState>Benchmarks konnten nicht geladen werden.</AdminEmptyState>;

  const active = data.jobs.find(isActive) ?? null;
  const lastDone = data.jobs.find((job) => !isActive(job)) ?? null;

  return (
    <div className="flex flex-col gap-lg">
      <AdminPanel title="Neuer Lauf">
        {!data.workerAlive ? (
          <p className="m-0 text-sm">
            Render-Worker nicht erreichbar. Der Container <code>reel-render</code> läuft nicht oder
            erreicht Redis nicht.
          </p>
        ) : (
          <div className="flex flex-col gap-md">
            <div className="flex flex-wrap items-end gap-sm">
              <div className="flex min-w-36 flex-col gap-xs">
                <Label htmlFor={durationId}>Länge</Label>
                <select
                  id={durationId}
                  className={selectCls}
                  value={duration}
                  onChange={(e) => setDuration(Number(e.target.value) as RenderBenchmarkDuration)}
                >
                  {DURATIONS.map((d) => (
                    <option key={d} value={d}>
                      {d} s
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex min-w-36 flex-col gap-xs">
                <Label htmlFor={workersId}>Worker</Label>
                <select
                  id={workersId}
                  className={selectCls}
                  value={workers}
                  onChange={(e) =>
                    setWorkers(
                      e.target.value === 'auto'
                        ? 'auto'
                        : (Number(e.target.value) as RenderBenchmarkWorkers)
                    )
                  }
                >
                  {WORKERS.map((w) => (
                    <option key={w} value={w}>
                      {w === 'auto' ? 'Automatisch' : w}
                    </option>
                  ))}
                </select>
              </div>
              <Button
                disabled={start.isPending || active !== null}
                onClick={() => start.mutate({ durationSeconds: duration, workers })}
              >
                Benchmark starten
              </Button>
            </div>
            {start.error && (
              <p className="m-0 text-sm text-red-700 dark:text-red-300">{start.error.message}</p>
            )}
            {active && <Progress job={active} />}
          </div>
        )}
      </AdminPanel>

      {lastDone && (
        <AdminPanel title="Letzter Lauf">
          <LastRun job={lastDone} />
        </AdminPanel>
      )}

      <AdminPanel title="Verlauf" flush>
        {data.jobs.length === 0 ? (
          <div className="p-md">
            <AdminEmptyState>Noch kein Benchmark gelaufen.</AdminEmptyState>
          </div>
        ) : (
          <table aria-label="Bisherige Läufe" className="w-full text-sm">
            <thead>
              <tr className="text-left text-grey-600 dark:text-grey-400">
                <th className="px-md py-1 font-normal">Gestartet</th>
                <th className="px-md py-1 font-normal">Länge</th>
                <th className="px-md py-1 font-normal">Worker</th>
                <th className="px-md py-1 font-normal">Status</th>
                <th className="px-md py-1 text-right font-normal">Gesamtzeit</th>
                <th className="px-md py-1 font-normal">Server</th>
              </tr>
            </thead>
            <tbody>
              {data.jobs.map((job) => (
                <tr key={job.id} className="border-t border-grey-200 dark:border-grey-800">
                  <td className="px-md py-1">
                    {new Date(job.createdAt).toLocaleString('de-DE', {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })}
                  </td>
                  <td className="px-md py-1 tabular-nums">{job.durationSeconds} s</td>
                  <td className="px-md py-1">
                    {job.workers === 'auto' ? 'Automatisch' : job.workers}
                  </td>
                  <td className="px-md py-1">{STATUS_LABELS[job.status]}</td>
                  <td className="px-md py-1 text-right tabular-nums">
                    {job.totalSeconds === null ? '–' : seconds(job.totalSeconds)}
                  </td>
                  <td className="px-md py-1">{hardwareLine(job)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </AdminPanel>
    </div>
  );
}
