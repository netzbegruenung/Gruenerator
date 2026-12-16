import { type OffboardingPreviewEntry, type OffboardingRun } from '@gruenerator/contracts';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
  Button,
  Skeleton,
  toast,
} from '@gruenerator/ui';

import { cn } from '../../../utils/cn';
import { AdminEmptyState, AdminPanel, AdminStat, AdminStatGrid } from '../components/adminUi';
import {
  useOffboardingPreview,
  useOffboardingRuns,
  useOffboardingStatus,
  useStartOffboardingRun,
} from '../hooks/useAdminOffboarding';

const dateTime = new Intl.DateTimeFormat('de-DE', { dateStyle: 'short', timeStyle: 'short' });

const RUN_STATUS_LABEL: Record<OffboardingRun['status'], string> = {
  running: 'Läuft …',
  success: 'Fertig',
  failed: 'Fehlgeschlagen',
};

function StatusPanel() {
  const { data, isLoading, isError, refetch, isFetching } = useOffboardingStatus();

  if (isLoading) return <Skeleton className="h-20 w-full" />;
  if (isError || !data) {
    return (
      <p role="alert" className="m-0 text-sm text-red-700 dark:text-red-300">
        Der Status konnte nicht geladen werden.
      </p>
    );
  }

  const ready = data.configured && data.apiReachable;
  return (
    <AdminPanel
      title="Verbindung zur Grüne-API"
      aside={
        <Button variant="ghost" size="sm" onClick={() => void refetch()} disabled={isFetching}>
          Erneut prüfen
        </Button>
      }
    >
      <p
        className={cn(
          'm-0 text-sm font-medium',
          ready ? 'text-foreground' : 'text-red-700 dark:text-red-300'
        )}
      >
        {ready ? 'Bereit' : data.message}
      </p>
      <p className="m-0 text-xs text-grey-600 dark:text-grey-400">
        {data.apiBaseUrl} · Dienst {data.serviceName ?? 'nicht gesetzt'} · Anmeldung per Basic Auth
        (GRUENE_API_USERNAME + GRUENE_API_PASSWORD)
      </p>
    </AdminPanel>
  );
}

function PreviewRow({ entry }: { entry: OffboardingPreviewEntry }) {
  return (
    <tr className="border-t border-grey-200 dark:border-grey-800">
      <td className="px-md py-xs">
        <div className="text-sm text-foreground">{entry.email ?? entry.username ?? '–'}</div>
        <div className="text-xs text-grey-600 dark:text-grey-400">
          {entry.username && entry.email ? `${entry.username} · ` : ''}
          Sherpa-ID {entry.sherpaId ?? '–'}
        </div>
      </td>
      <td className="px-md py-xs text-sm">
        {entry.lookupFailed ? (
          <span className="text-red-700 dark:text-red-300">Suche fehlgeschlagen</span>
        ) : entry.match ? (
          <>
            <div className="text-foreground">
              {entry.match.displayName || entry.match.email || entry.match.profileId}
            </div>
            <div className="text-xs text-grey-600 dark:text-grey-400">wird gelöscht</div>
          </>
        ) : (
          <span className="text-grey-600 dark:text-grey-400">kein Konto</span>
        )}
      </td>
    </tr>
  );
}

function PreviewPanel({ disabled }: { disabled: boolean }) {
  const { data, isFetching, isError, error, refetch } = useOffboardingPreview();

  return (
    <AdminPanel
      flush
      title="Vorschau"
      description="Wen die Grüne-API zum Offboarding meldet und welches Grünerator-Konto ein Lauf löschen würde. Ändert nichts."
      aside={
        <Button
          variant="secondary"
          size="sm"
          onClick={() => void refetch()}
          disabled={disabled || isFetching}
        >
          {isFetching ? 'Lädt …' : data ? 'Neu laden' : 'Vorschau laden'}
        </Button>
      }
    >
      {isError && (
        <p role="alert" className="m-0 px-md pb-md text-sm text-red-700 dark:text-red-300">
          {(error as Error).message}
        </p>
      )}
      {data && (
        <div className="flex flex-col gap-sm px-md pb-md">
          <AdminStatGrid>
            <AdminStat label="Gemeldet" value={data.total} />
            <AdminStat label="Mit Grünerator-Konto" value={data.found} />
            <AdminStat label="Ohne Konto" value={data.notFound} />
            <AdminStat label="Suche fehlgeschlagen" value={data.lookupFailed} />
          </AdminStatGrid>
          {data.entries.length === 0 ? (
            <AdminEmptyState>Niemand wartet auf das Offboarding.</AdminEmptyState>
          ) : (
            <div className="max-h-[480px] overflow-auto rounded-xl border border-grey-200 dark:border-grey-800">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="text-xs text-grey-600 dark:text-grey-400">
                    <th scope="col" className="px-md py-xs font-medium">
                      Grünes Netz
                    </th>
                    <th scope="col" className="px-md py-xs font-medium">
                      Grünerator
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.entries.map((entry) => (
                    <PreviewRow key={entry.grueneNetzId} entry={entry} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </AdminPanel>
  );
}

function StartRunButton({ disabled }: { disabled: boolean }) {
  const start = useStartOffboardingRun();
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button disabled={disabled || start.isPending}>Offboarding starten</Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Offboarding jetzt starten?</AlertDialogTitle>
          <AlertDialogDescription>
            Jedes Konto, das die Grüne-API meldet, wird endgültig gelöscht — samt Dokumenten,
            Notebooks und Keycloak-Konto. Lässt sich ein Konto nicht löschen, wird es anonymisiert.
            Das Ergebnis geht an die Grüne-API zurück. Rückgängig machen lässt sich das nicht.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Abbrechen</AlertDialogCancel>
          <AlertDialogAction
            onClick={() =>
              start.mutate(undefined, {
                onSuccess: () => toast.success('Offboarding gestartet.'),
                onError: (error) => toast.error(error.message),
              })
            }
          >
            Endgültig offboarden
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function RunRow({ run }: { run: OffboardingRun }) {
  return (
    <li className="list-none border-t border-grey-200 px-md py-sm first:border-t-0 dark:border-grey-800">
      <div className="flex flex-wrap items-baseline justify-between gap-x-md">
        <span className="text-sm font-medium text-foreground">
          {dateTime.format(new Date(run.startedAt))}
          {run.startedBy && (
            <span className="font-normal text-grey-600 dark:text-grey-400"> · {run.startedBy}</span>
          )}
        </span>
        <span
          className={cn(
            'text-xs font-medium',
            run.status === 'failed'
              ? 'text-red-700 dark:text-red-300'
              : 'text-grey-600 dark:text-grey-400'
          )}
        >
          {RUN_STATUS_LABEL[run.status]}
        </span>
      </div>
      {run.status !== 'running' && (
        <div className="text-xs text-grey-600 dark:text-grey-400">
          {run.deleted} gelöscht, {run.anonymized} anonymisiert, {run.notFound} ohne Konto,{' '}
          {run.failed} fehlgeschlagen
          {run.retriesProcessed > 0 && `, ${run.retriesProcessed} Meldungen nachgeholt`}
        </div>
      )}
      {run.errorMessage && (
        <div className="text-xs text-red-700 dark:text-red-300">{run.errorMessage}</div>
      )}
    </li>
  );
}

/** Offboarding aus dem Grünen Netz: der einzige Weg, es auszulösen. */
export default function OffboardingTab() {
  const status = useOffboardingStatus();
  const { data: runs, isLoading, isError } = useOffboardingRuns();
  const ready = Boolean(status.data?.configured && status.data.apiReachable);
  const running = runs?.some((run) => run.status === 'running') ?? false;

  return (
    <>
      <StatusPanel />
      <PreviewPanel disabled={!ready} />

      <AdminPanel
        flush
        title="Läufe"
        aside={<StartRunButton disabled={!ready || running} />}
        description="Es gibt keinen automatischen Lauf. Gespeichert werden nur die Zahlen."
      >
        {isLoading ? (
          <div className="px-md pb-md">
            <Skeleton className="h-12 w-full" />
          </div>
        ) : isError ? (
          <p role="alert" className="m-0 px-md pb-md text-sm text-red-700 dark:text-red-300">
            Die Läufe konnten nicht geladen werden.
          </p>
        ) : !runs || runs.length === 0 ? (
          <div className="px-md pb-md">
            <AdminEmptyState>Noch kein Lauf.</AdminEmptyState>
          </div>
        ) : (
          <ul className="m-0 p-0">
            {runs.map((run) => (
              <RunRow key={run.id} run={run} />
            ))}
          </ul>
        )}
      </AdminPanel>
    </>
  );
}
