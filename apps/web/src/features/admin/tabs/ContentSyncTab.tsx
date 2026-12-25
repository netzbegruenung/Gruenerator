import {
  type ContentSyncFinding,
  type ContentSyncFindingKind,
  type ContentSyncRun,
  describeContentSyncFinding,
} from '@gruenerator/contracts';
import { Skeleton, Switch, toast } from '@gruenerator/ui';
import { useId, useState } from 'react';

import { cn } from '../../../utils/cn';
import SegmentedControl from '../../settings/components/SegmentedControl';
import { AdminEmptyState, AdminPanel } from '../components/adminUi';
import {
  type ContentSyncRunTarget,
  useContentSyncHealth,
  useContentSyncRuns,
  useContentSyncSettings,
  useSetContentSyncEmail,
} from '../hooks/useAdminContentSync';

type View = 'findings' | 'history';

const VIEWS: { value: View; label: string }[] = [
  { value: 'findings', label: 'Auffälligkeiten' },
  { value: 'history', label: 'Verlauf' },
];

const KIND_LABEL: Record<ContentSyncFindingKind, string> = {
  aborted: 'Abgebrochen',
  systemic: 'Mehrere Quellen',
  errors: 'Fehler',
  empty: 'Nichts gefunden',
  stale: 'Verstummt',
  missing: 'Kein Lauf',
};

const dateTime = new Intl.DateTimeFormat('de-DE', { dateStyle: 'short', timeStyle: 'short' });
const relative = new Intl.RelativeTimeFormat('de-DE', { numeric: 'auto' });

function ago(iso: string): string {
  const minutes = Math.round((Date.parse(iso) - Date.now()) / 60_000);
  if (Math.abs(minutes) < 60) return relative.format(minutes, 'minute');
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 48) return relative.format(hours, 'hour');
  return relative.format(Math.round(hours / 24), 'day');
}

function formatDuration(ms: number): string {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} s` : `${Math.round(s / 60)} min`;
}

function LoadError({ children }: { children: string }) {
  return (
    <p role="alert" className="m-0 text-sm text-red-700 dark:text-red-300">
      {children}
    </p>
  );
}

function ListSkeleton() {
  return (
    <div className="flex flex-col gap-sm">
      {Array.from({ length: 4 }, (_, i) => (
        <Skeleton key={i} className="h-14 w-full" />
      ))}
    </div>
  );
}

function EmailSwitch() {
  const id = useId();
  const { data: enabled, isLoading } = useContentSyncSettings();
  const setEmail = useSetContentSyncEmail();

  return (
    <AdminPanel>
      <div className="flex items-start gap-md">
        <Switch
          id={id}
          checked={enabled ?? false}
          disabled={isLoading || setEmail.isPending}
          onCheckedChange={(next) =>
            setEmail.mutate(next, {
              onError: () => toast.error('Die Einstellung konnte nicht gespeichert werden.'),
            })
          }
        />
        <div>
          <label htmlFor={id} className="text-sm font-medium text-foreground">
            Neue Auffälligkeiten per Mail senden
          </label>
          <p className="m-0 text-sm text-grey-600 dark:text-grey-400">
            Eine Mail, sobald eine Auffälligkeit neu auftritt, nicht bei jedem Lauf. Ist der
            Schalter aus, steht alles nur hier.
          </p>
        </div>
      </div>
    </AdminPanel>
  );
}

function findingLabel(finding: ContentSyncFinding): string {
  return finding.landesverband && finding.kind !== 'systemic'
    ? `${finding.title} · ${finding.landesverband}`
    : finding.title;
}

function FindingRow({
  finding,
  onShowRuns,
}: {
  finding: ContentSyncFinding;
  onShowRuns: (target: ContentSyncRunTarget) => void;
}) {
  const run = finding.run;
  return (
    <li className="list-none border-t border-grey-200 px-md py-sm first:border-t-0 dark:border-grey-800">
      <div className="flex flex-wrap items-baseline gap-x-sm">
        <span className="text-xs font-medium text-red-700 dark:text-red-300">
          {KIND_LABEL[finding.kind]}
        </span>
        <span className="text-sm font-medium text-foreground break-all">
          {findingLabel(finding)}
        </span>
      </div>
      <p className="m-0 text-sm text-grey-700 dark:text-grey-300">
        {describeContentSyncFinding(finding)}
      </p>
      {finding.affected.length > 0 && (
        <p className="m-0 text-xs text-grey-600 dark:text-grey-400">
          {finding.affected.join(', ')}
        </p>
      )}
      {finding.samples.length > 0 && (
        <ul className="mt-xs mb-0 pl-md text-xs text-grey-600 break-all dark:text-grey-400">
          {finding.samples.map((sample) => (
            <li key={sample}>{sample}</li>
          ))}
        </ul>
      )}
      <div className="mt-xs flex flex-wrap gap-md text-xs">
        {run && (
          <button
            type="button"
            onClick={() =>
              onShowRuns({
                sourceId: run.sourceId,
                ...(run.landesverband ? { landesverband: run.landesverband } : {}),
              })
            }
            className="text-primary-700 underline dark:text-primary-400"
          >
            Läufe ansehen
          </button>
        )}
        {finding.runUrl && (
          <a
            href={finding.runUrl}
            target="_blank"
            rel="noreferrer"
            className="text-primary-700 underline dark:text-primary-400"
          >
            GitHub-Lauf öffnen
          </a>
        )}
      </div>
    </li>
  );
}

const COMPARISON_WARMUP_MS = 7 * 24 * 60 * 60 * 1000;

function FindingsView({ onShowRuns }: { onShowRuns: (target: ContentSyncRunTarget) => void }) {
  const { data, isLoading, isError } = useContentSyncHealth();
  if (isLoading) return <ListSkeleton />;
  if (isError || !data)
    return <LoadError>Die Auffälligkeiten konnten nicht geladen werden.</LoadError>;

  const warmingUp =
    !data.comparableSince || Date.now() - Date.parse(data.comparableSince) < COMPARISON_WARMUP_MS;

  return (
    <>
      <p className="m-0 text-sm text-grey-600 dark:text-grey-400">
        {data.healthySources} Quellen unauffällig
        {data.lastRunAt && ` · letzter Lauf ${ago(data.lastRunAt)}`}
        {warmingUp &&
          ` · Zahlen je Quelle ${data.comparableSince ? `seit ${dateTime.format(new Date(data.comparableSince))}` : 'noch keine'}, „Verstummt“ braucht einige Wochen Vorgeschichte`}
      </p>
      {data.findings.length === 0 ? (
        <AdminEmptyState>Keine Auffälligkeiten. Alle Quellen laufen wie gewohnt.</AdminEmptyState>
      ) : (
        <AdminPanel flush title={`${data.findings.length} Auffälligkeiten`}>
          <ul className="m-0 p-0">
            {data.findings.map((finding) => (
              <FindingRow key={finding.key} finding={finding} onShowRuns={onShowRuns} />
            ))}
          </ul>
        </AdminPanel>
      )}
    </>
  );
}

function hasProblem(run: ContentSyncRun): boolean {
  return run.status === 'failed' || run.errors > 0;
}

function RunDetails({ run }: { run: ContentSyncRun }) {
  // De-duplicated: the same message can repeat, and it doubles as the list key.
  const samples = [
    ...new Set(run.failureMessage ? [run.failureMessage, ...run.errorSamples] : run.errorSamples),
  ];
  const deadLinks = [...new Set(run.deadLinkSamples)];
  const sources = run.sources.length > 1 ? run.sources : [];
  if (samples.length === 0 && deadLinks.length === 0 && sources.length === 0 && !run.runUrl)
    return null;
  return (
    <details className="mt-xs">
      <summary className="cursor-pointer text-xs text-grey-600 dark:text-grey-400">Details</summary>
      {sources.length > 0 && (
        <ul className="mt-xs mb-0 pl-md text-xs text-foreground">
          {sources.map((s) => (
            <li key={s.sourceId}>
              {s.name}: +{s.stored} neu, {s.updated} aktualisiert, {s.skipped} unverändert
              {s.errors > 0 && `, ${s.errors} Fehler`}
            </li>
          ))}
        </ul>
      )}
      <ul className="mt-xs mb-0 pl-md text-xs text-foreground break-all">
        {samples.map((s) => (
          <li key={`e:${s}`}>{s}</li>
        ))}
        {deadLinks.map((s) => (
          <li key={`d:${s}`} className="text-grey-600 dark:text-grey-400">
            Toter Link: {s}
          </li>
        ))}
      </ul>
      {run.runUrl && (
        <a
          href={run.runUrl}
          target="_blank"
          rel="noreferrer"
          className="text-xs text-primary-700 underline dark:text-primary-400"
        >
          GitHub-Lauf öffnen
        </a>
      )}
    </details>
  );
}

function RunRow({ run }: { run: ContentSyncRun }) {
  const status =
    run.status === 'failed' ? 'Abgebrochen' : run.errors > 0 ? `${run.errors} Fehler` : 'OK';
  return (
    <li className="list-none border-t border-grey-200 px-md py-sm first:border-t-0 dark:border-grey-800">
      <div className="flex flex-wrap items-baseline justify-between gap-x-md">
        <span className="text-sm font-medium text-foreground">
          {run.name}
          {run.dryRun && (
            <span className="font-normal text-grey-600 dark:text-grey-400"> · Probelauf</span>
          )}
        </span>
        <span
          className={cn(
            'text-xs font-medium',
            hasProblem(run) ? 'text-red-700 dark:text-red-300' : 'text-grey-600 dark:text-grey-400'
          )}
        >
          {status}
        </span>
      </div>
      <div className="text-xs text-grey-600 dark:text-grey-400">
        {dateTime.format(new Date(run.startedAt))} · {run.recent ? 'stündlich' : 'voll'} ·{' '}
        {formatDuration(run.durationMs)} · +{run.stored} neu, {run.updated} aktualisiert,{' '}
        {run.skipped} unverändert
        {run.deadLinks > 0 && `, ${run.deadLinks} tote Links`}
      </div>
      <RunDetails run={run} />
    </li>
  );
}

function HistoryView({
  target,
  onClearTarget,
}: {
  target: ContentSyncRunTarget | null;
  onClearTarget: () => void;
}) {
  const { data, isLoading, isError, fetchNextPage, hasNextPage, isFetchingNextPage } =
    useContentSyncRuns(target);
  const runs = data?.pages.flatMap((page) => page.runs) ?? [];

  return (
    <>
      {target && (
        <p className="m-0 text-sm text-grey-600 dark:text-grey-400">
          Nur {target.landesverband ? `Landesverband ${target.landesverband}` : target.sourceId}
          {' · '}
          <button
            type="button"
            onClick={onClearTarget}
            className="text-primary-700 underline dark:text-primary-400"
          >
            Alle Läufe zeigen
          </button>
        </p>
      )}
      {isLoading ? (
        <ListSkeleton />
      ) : isError ? (
        <LoadError>Die Sync-Läufe konnten nicht geladen werden.</LoadError>
      ) : runs.length === 0 ? (
        <AdminEmptyState>Noch keine Läufe.</AdminEmptyState>
      ) : (
        <AdminPanel flush title="Verlauf">
          <ul className="m-0 p-0">
            {runs.map((run) => (
              <RunRow key={run.id} run={run} />
            ))}
          </ul>
          {hasNextPage && (
            <div className="border-t border-grey-200 px-md py-sm dark:border-grey-800">
              <button
                type="button"
                onClick={() => void fetchNextPage()}
                disabled={isFetchingNextPage}
                className="text-sm text-primary-700 underline disabled:opacity-60 dark:text-primary-400"
              >
                {isFetchingNextPage ? 'Lädt …' : 'Ältere Läufe laden'}
              </button>
            </div>
          )}
        </AdminPanel>
      )}
    </>
  );
}

/** Content-Sync: was gerade schiefläuft, darunter der Verlauf zum Nachsehen. */
export default function ContentSyncTab() {
  const [view, setView] = useState<View>('findings');
  const [target, setTarget] = useState<ContentSyncRunTarget | null>(null);

  return (
    <>
      <EmailSwitch />
      <div className="flex flex-wrap items-center gap-md">
        <SegmentedControl aria-label="Ansicht" value={view} onChange={setView} options={VIEWS} />
      </div>
      {view === 'findings' ? (
        <FindingsView
          onShowRuns={(next) => {
            setTarget(next);
            setView('history');
          }}
        />
      ) : (
        <HistoryView target={target} onClearTarget={() => setTarget(null)} />
      )}
    </>
  );
}
