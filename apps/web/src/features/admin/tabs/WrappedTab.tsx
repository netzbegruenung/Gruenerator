import {
  landesverbandIdSchema,
  type WrappedAdminSnapshot,
  type WrappedComputeBody,
  type WrappedComputeResponse,
  type WrappedOmitSection,
} from '@gruenerator/contracts';
import { Button, Checkbox, Skeleton, useAnnouncement } from '@gruenerator/ui';
import { useState } from 'react';

import { AdminPanel } from '../components/adminUi';
import { useWrappedAdminStatus, useWrappedRun } from '../hooks/useAdminWrapped';

type RunRow = WrappedComputeResponse['rows'][number];

const PLATFORM = 'platform';

const OMIT_SECTIONS: { key: WrappedOmitSection; label: string }[] = [
  { key: 'persons', label: 'Köpfe' },
  { key: 'terms', label: 'Begriffe' },
  { key: 'topics', label: 'Themen' },
];

const RUN_LABEL: Record<RunRow['status'], string> = {
  ok: 'Reicht',
  too_few: 'Zu wenig Material',
  unavailable: 'Nicht verfügbar',
  written: 'Neu gerechnet',
  published: 'Veröffentlicht',
  missing: 'Nichts zum Veröffentlichen',
};

const ACTION_LABEL: Record<WrappedComputeBody['action'], string> = {
  dry: 'Abdeckung prüfen',
  compute: 'Neu rechnen',
  publish: 'Veröffentlichen',
};

const dateTime = new Intl.DateTimeFormat('de-DE', { dateStyle: 'short', timeStyle: 'short' });
const day = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium' });

function previewHref(ref: string): string {
  return ref === PLATFORM ? '/wrapped?preview=1' : `/wrapped/${ref}?preview=1`;
}

function stateLabel(snapshot: WrappedAdminSnapshot): string {
  if (snapshot.publishedAt)
    return `Veröffentlicht ${dateTime.format(new Date(snapshot.publishedAt))}`;
  if (snapshot.computedAt) return `Entwurf vom ${dateTime.format(new Date(snapshot.computedAt))}`;
  return 'Noch nicht gerechnet';
}

/** Rechnen setzt eine Story auf Entwurf zurück, Veröffentlichen gibt alle Entwürfe frei. */
function confirmText(body: WrappedComputeBody, snapshots: WrappedAdminSnapshot[]): string | null {
  if (body.action === 'dry') return null;
  if (body.action === 'publish') {
    return body.lv ? null : 'Alle gerechneten Stories werden veröffentlicht, ohne neu zu rechnen.';
  }
  const hit = snapshots.filter((s) => s.publishedAt && (!body.lv || s.ref === body.lv));
  if (hit.length === 0) return null;
  return hit.length === 1
    ? `„${hit[0]?.name}“ ist veröffentlicht und wird durch das Neurechnen wieder zum Entwurf.`
    : `${hit.length} veröffentlichte Stories werden durch das Neurechnen wieder zu Entwürfen.`;
}

function OmitChoice({
  lvId,
  name,
  chosen,
  onToggle,
}: {
  lvId: string;
  name: string;
  chosen: ReadonlySet<WrappedOmitSection>;
  onToggle: (section: WrappedOmitSection, on: boolean) => void;
}) {
  return (
    <fieldset className="m-0 flex flex-wrap items-center gap-x-sm gap-y-1 border-0 p-0 text-xs text-grey-600 dark:text-grey-400">
      <legend className="sr-only">Beim Rechnen leeren für {name}</legend>
      <span aria-hidden="true">Leeren:</span>
      {OMIT_SECTIONS.map(({ key, label }) => {
        const id = `wrapped-omit-${lvId}-${key}`;
        return (
          <span key={key} className="inline-flex items-center gap-1">
            <Checkbox
              id={id}
              checked={chosen.has(key)}
              onCheckedChange={(next) => onToggle(key, next === true)}
            />
            <label htmlFor={id}>{label}</label>
          </span>
        );
      })}
    </fieldset>
  );
}

function StoryRow({
  snapshot,
  run,
  omit,
  busy,
  onToggleOmit,
  onRun,
}: {
  snapshot: WrappedAdminSnapshot;
  run: RunRow | undefined;
  omit: ReadonlySet<WrappedOmitSection>;
  busy: boolean;
  onToggleOmit: (section: WrappedOmitSection, on: boolean) => void;
  onRun: (body: WrappedComputeBody) => void;
}) {
  const parsed = landesverbandIdSchema.safeParse(snapshot.ref);
  const lv = parsed.success ? parsed.data : null;
  const isLv = lv !== null;
  return (
    <li className="flex list-none flex-col gap-1 border-t border-grey-200 px-md py-sm first:border-t-0 dark:border-grey-800">
      <div className="flex flex-wrap items-baseline justify-between gap-x-md gap-y-1">
        <span className="text-sm font-medium text-foreground">{snapshot.name}</span>
        <span
          className={
            snapshot.publishedAt
              ? 'text-xs font-medium text-primary-700 dark:text-primary-400'
              : 'text-xs text-grey-600 dark:text-grey-400'
          }
        >
          {stateLabel(snapshot)}
        </span>
      </div>
      {run && (
        <div className="text-xs text-grey-600 dark:text-grey-400">
          Letzter Lauf: {RUN_LABEL[run.status]}
          {run.status !== 'published' && run.status !== 'missing' && (
            <>
              {' '}
              · {isLv
                ? `${run.dated} datierte Dokumente`
                : `${run.documents} erstellte Inhalte`} · {run.topics}{' '}
              {isLv ? 'Themen' : 'Funktionen'} · {run.quizzes} Quizfragen
            </>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-md gap-y-xs">
        {lv && <OmitChoice lvId={lv} name={snapshot.name} chosen={omit} onToggle={onToggleOmit} />}
        <div className="ml-auto flex flex-wrap items-center gap-xs">
          {snapshot.computedAt && (
            <a
              href={previewHref(snapshot.ref)}
              target="_blank"
              rel="noreferrer"
              aria-label={`Vorschau von ${snapshot.name}`}
              className="text-sm text-primary-700 underline dark:text-primary-400"
            >
              Vorschau
            </a>
          )}
          {lv && (
            <>
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                aria-label={`${snapshot.name} neu rechnen`}
                onClick={() =>
                  onRun({
                    action: 'compute',
                    lv,
                    omit: [...omit].map((section) => `${lv}:${section}`),
                  })
                }
              >
                Neu rechnen
              </Button>
              {snapshot.computedAt && !snapshot.publishedAt && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  aria-label={`${snapshot.name} veröffentlichen`}
                  onClick={() => onRun({ action: 'publish', lv })}
                >
                  Veröffentlichen
                </Button>
              )}
            </>
          )}
        </div>
      </div>
    </li>
  );
}

/**
 * Grünerator Wrapped: die eingefrorenen Stories der Ausgabe prüfen, rechnen und
 * veröffentlichen. Die Freigabe für alle bleibt eine Code-Änderung
 * (`WRAPPED_ADMIN_ONLY`), kein Schalter hier.
 */
export default function WrappedTab() {
  const { data: status, isLoading, isError } = useWrappedAdminStatus();
  const run = useWrappedRun();
  const [omit, setOmit] = useState<Map<string, Set<WrappedOmitSection>>>(new Map());
  const [lastRun, setLastRun] = useState<Map<string, RunRow>>(new Map());
  const [pending, setPending] = useState<{ body: WrappedComputeBody; text: string } | null>(null);
  const runMessage =
    run.isPending && run.variables
      ? `${ACTION_LABEL[run.variables.action]} läuft … das dauert bis zu einer Minute.`
      : run.isSuccess && run.data
        ? `${ACTION_LABEL[run.data.action]}: fertig.`
        : '';
  useAnnouncement(runMessage, 'polite');
  useAnnouncement(run.isError ? run.error.message : '', 'assertive');

  if (isLoading) {
    return (
      <div className="flex flex-col gap-sm">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    );
  }
  if (isError || !status) {
    return (
      <p role="alert" className="m-0 text-sm text-red-700 dark:text-red-300">
        Der Wrapped-Stand konnte nicht geladen werden.
      </p>
    );
  }

  const snapshots = status.snapshots;
  const busy = run.isPending;
  const drafts = snapshots.filter((s) => s.computedAt && !s.publishedAt).length;

  function toggleOmit(lvId: string, section: WrappedOmitSection, on: boolean) {
    setOmit((prev) => {
      const next = new Map(prev);
      const sections = new Set(next.get(lvId));
      if (on) sections.add(section);
      else sections.delete(section);
      next.set(lvId, sections);
      return next;
    });
  }

  function execute(body: WrappedComputeBody) {
    setPending(null);
    run.mutate(body, {
      onSuccess: (result) =>
        setLastRun((prev) => {
          const next = new Map(prev);
          for (const row of result.rows) next.set(row.ref, row);
          return next;
        }),
    });
  }

  function request(body: WrappedComputeBody) {
    const text = confirmText(body, snapshots);
    if (text) setPending({ body, text });
    else execute(body);
  }

  const allOmit = [...omit].flatMap(([lvId, sections]) =>
    [...sections].map((section) => `${lvId}:${section}`)
  );

  return (
    <>
      <AdminPanel>
        <p className="m-0 max-w-[72ch] text-sm text-grey-600 dark:text-grey-400">
          Ausgabe {status.edition}: {day.format(new Date(status.from))} bis{' '}
          {day.format(new Date(status.to))}. Die Zahlen werden einmal gerechnet und eingefroren.
          Zuerst die Abdeckung prüfen, dann rechnen, in der Vorschau durchsehen und veröffentlichen.
          Verrauschte Köpfe, Begriffe oder Themen eines Landesverbands lassen sich vor dem Rechnen
          leeren; die Auswahl gilt nur für den nächsten Lauf.
        </p>
        {status.adminOnly && (
          <p className="m-0 mt-sm max-w-[72ch] text-sm text-foreground">
            Wrapped ist noch nur für Instanz-Admins sichtbar. Veröffentlichte Stories sehen alle
            anderen erst, wenn die Freigabe im Code aufgehoben ist (<code>WRAPPED_ADMIN_ONLY</code>
            ).
          </p>
        )}
        <div className="mt-md flex flex-wrap items-center gap-sm">
          <Button variant="outline" disabled={busy} onClick={() => request({ action: 'dry' })}>
            Abdeckung prüfen
          </Button>
          <Button
            variant="brand"
            disabled={busy}
            onClick={() =>
              request({ action: 'compute', ...(allOmit.length ? { omit: allOmit } : {}) })
            }
          >
            Alle neu rechnen
          </Button>
          <Button
            variant="outline"
            disabled={busy || drafts === 0}
            onClick={() => request({ action: 'publish' })}
          >
            Alle veröffentlichen
          </Button>
          <a
            href={previewHref(PLATFORM)}
            target="_blank"
            rel="noreferrer"
            className="text-sm text-primary-700 underline dark:text-primary-400"
          >
            Vorschau öffnen
          </a>
        </div>
        <div className="mt-sm text-sm text-grey-600 dark:text-grey-400">{runMessage}</div>
        {run.isError && (
          <p className="m-0 mt-xs text-sm text-red-700 dark:text-red-300">{run.error.message}</p>
        )}
      </AdminPanel>

      {pending && (
        <div
          role="alertdialog"
          aria-label="Wrapped-Lauf bestätigen"
          className="flex flex-wrap items-center gap-sm rounded-xl border border-grey-200 p-sm text-sm dark:border-grey-800"
        >
          <span className="flex-1 basis-72">{pending.text}</span>
          <Button variant="brand" size="sm" onClick={() => execute(pending.body)}>
            Bestätigen
          </Button>
          <Button variant="outline" size="sm" onClick={() => setPending(null)}>
            Abbrechen
          </Button>
        </div>
      )}

      <AdminPanel flush title="Stories">
        <ul className="m-0 p-0">
          {snapshots.map((snapshot) => (
            <StoryRow
              key={snapshot.ref}
              snapshot={snapshot}
              run={lastRun.get(snapshot.ref)}
              omit={omit.get(snapshot.ref) ?? new Set()}
              busy={busy}
              onToggleOmit={(section, on) => toggleOmit(snapshot.ref, section, on)}
              onRun={request}
            />
          ))}
        </ul>
      </AdminPanel>
    </>
  );
}
