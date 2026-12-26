/**
 * /studio/ki-schnitt/:slug — one KI-Schnitt: progress while the worker runs,
 * then the cut screen; `/teilen` holds the finished video and the post texts.
 */
import { type VideoAiProjectDto, type VideoAiStatus } from '@gruenerator/contracts';
import { extractSlugSuffix } from '@gruenerator/shared/utils';
import { Button, ConfirmDialogProvider, useAnnouncement, useIsNarrowerThan } from '@gruenerator/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Circle, CircleAlert, Loader2, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';

import { CutScreen } from './cut/CutScreen';
import { FinishedVideoBlock } from './FinishedVideoBlock';
import KiSchnittHighlights from './KiSchnittHighlights';
import { ProjectHeader, type ProjectStep } from './ProjectHeader';
import { useProjectStore } from './useProjectStore';
import {
  cancelProject,
  getProject,
  isActive,
  projectHasRunningRender,
  projectQueryKey,
  projectsQueryKey,
  removeProject,
  retryProject,
  STATUS_LABEL,
} from './videoAiApi';

import { useDocumentTitle } from '@/components/hooks/useDocumentTitle';

/** The worker's three phases; `queued` has none running yet. */
const STEPS = [
  { status: 'analyzing', label: 'Sichten' },
  { status: 'cutting', label: 'Schneiden' },
  { status: 'designing', label: 'Gestalten' },
] as const satisfies readonly { status: VideoAiStatus; label: string }[];

function Steps({ status }: { status: VideoAiStatus }) {
  const current = STEPS.findIndex((s) => s.status === status);
  return (
    <ol className="mx-auto mt-md flex flex-wrap justify-center gap-x-md gap-y-xs text-sm">
      {STEPS.map((step, i) => {
        const done = current > i;
        const running = current === i;
        const Icon = done ? Check : running ? Loader2 : Circle;
        return (
          <li
            key={step.status}
            {...(running ? { 'aria-current': 'step' as const } : {})}
            className={`flex items-center gap-1 ${running ? 'font-semibold text-foreground-heading' : done ? '' : 'text-grey-500'}`}
          >
            <Icon className={`size-4 ${running ? 'animate-spin' : ''}`} aria-hidden />
            {step.label}
          </li>
        );
      })}
    </ol>
  );
}

function ProjectBody({ project }: { project: VideoAiProjectDto }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { store, refetch } = useProjectStore(project);
  const onError = (error: Error) => toast.error(error.message);

  const cancel = useMutation({
    mutationFn: () => cancelProject(project.id),
    onSuccess: () => void refetch(),
    onError,
  });
  const retry = useMutation({
    mutationFn: () => retryProject(project.id),
    // The status is active again, so the page polls again.
    onSuccess: store,
    onError,
  });
  // "Nochmal versuchen" disappears with its panel: the focus moves on to the progress.
  const progress = useRef<HTMLDivElement>(null);
  const retried = retry.isSuccess && isActive(project.status);
  useEffect(() => {
    if (retried) progress.current?.focus();
  }, [retried]);
  const remove = useMutation({
    mutationFn: () => removeProject(project.id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: projectsQueryKey });
      void navigate('/studio/ki-schnitt');
    },
    onError,
  });

  useAnnouncement(isActive(project.status) ? `${STATUS_LABEL[project.status]} …` : '', 'polite');

  const trash = (
    <Button variant="outline" size="sm" onClick={() => remove.mutate()} disabled={remove.isPending}>
      In den Papierkorb
    </Button>
  );

  if (isActive(project.status)) {
    return (
      <div
        ref={progress}
        tabIndex={-1}
        className="mt-lg rounded-xl border border-grey-200 p-lg text-center outline-none dark:border-grey-700"
      >
        <Loader2 className="mx-auto h-8 w-8 animate-spin text-grey-500" aria-hidden />
        <p className="mt-sm font-medium">{STATUS_LABEL[project.status]} …</p>
        {/* A highlights search stays at `analyzing` until its proposals are ready. */}
        {project.brief.mode !== 'highlights' && <Steps status={project.status} />}
        <p className="mt-xs text-sm text-grey-500">
          Das dauert ein paar Minuten. Du kannst die Seite schließen; du bekommst eine
          Benachrichtigung.
        </p>
        <Button
          variant="outline"
          className="mt-md"
          onClick={() => cancel.mutate()}
          disabled={cancel.isPending}
        >
          Abbrechen
        </Button>
      </div>
    );
  }

  const endActions = (
    <div className="mt-md space-y-sm">
      <Button onClick={() => retry.mutate()} disabled={retry.isPending}>
        {retry.isPending && <Loader2 className="animate-spin" aria-hidden />}
        Nochmal versuchen
      </Button>
      <p className="text-sm text-muted-foreground">
        Mit denselben Dateien, ohne neues Hochladen. Kostet so viele Bäume wie beim ersten Mal.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-sm">
        <Button asChild variant="outline" size="sm">
          <Link to="/studio/ki-schnitt">Neuen KI-Schnitt anlegen</Link>
        </Button>
        {trash}
      </div>
    </div>
  );

  // The person stopped it themselves: news, not an error.
  if (project.status === 'cancelled') {
    return (
      <div
        role="status"
        className="mt-lg rounded-xl border border-grey-200 p-lg text-center dark:border-grey-700"
      >
        <X className="mx-auto size-8 text-grey-500" aria-hidden />
        <h2 className="mt-sm text-lg font-semibold">{STATUS_LABEL[project.status]}</h2>
        {project.error && <p className="mt-xs text-sm text-grey-500">{project.error}</p>}
        {endActions}
      </div>
    );
  }

  if (project.status !== 'ready') {
    return (
      <div
        role="alert"
        className="mt-lg rounded-xl border border-grey-200 p-lg text-center dark:border-grey-700"
      >
        <CircleAlert className="mx-auto size-8 text-red-600 dark:text-red-400" aria-hidden />
        <h2 className="mt-sm text-lg font-semibold text-red-600 dark:text-red-400">
          {STATUS_LABEL[project.status]}
        </h2>
        {project.error && <p className="mt-xs text-sm text-grey-500">{project.error}</p>}
        {endActions}
      </div>
    );
  }

  // A ready highlights project has proposals, no versions and nothing to preview.
  if (project.brief.mode === 'highlights') {
    return (
      <>
        <KiSchnittHighlights project={project} />
        <div className="mt-lg">{trash}</div>
      </>
    );
  }

  return null;
}

export default function KiSchnittProjectPage() {
  const { slug = '', step: wanted } = useParams();
  const step: ProjectStep = wanted === 'teilen' || wanted === 'material' ? wanted : 'schnitt';
  const ref = extractSlugSuffix(slug) ?? slug;
  const { data, isLoading, isError } = useQuery({
    queryKey: projectQueryKey(ref),
    enabled: ref.length > 0,
    queryFn: () => getProject(ref),
    refetchInterval: (query) =>
      isActive(query.state.data?.status) || projectHasRunningRender(query.state.data)
        ? 3000
        : false,
  });
  useDocumentTitle(data ? `${data.title} – KI-Schnitt – Grünerator` : 'KI-Schnitt – Grünerator');

  const root = useRef<HTMLDivElement>(null);
  const compact = useIsNarrowerThan(root, 900);

  if (data?.status === 'ready' && data.version !== null && step === 'schnitt') {
    // Keyed: paging to another clip must not carry unsaved edits along.
    return (
      <ConfirmDialogProvider>
        <CutScreen key={data.id} project={data} />
      </ConfirmDialogProvider>
    );
  }
  return (
    <div ref={root} className="flex h-dvh min-h-0 flex-col bg-background text-foreground">
      {data && <ProjectHeader project={data} current={step} compact={compact} />}
      <div className="min-h-0 flex-1 overflow-y-auto px-md pb-lg">
        <div className="mx-auto w-full max-w-[60rem]">
          {isLoading ? (
            <p role="status" className="mt-lg">
              Wird geladen …
            </p>
          ) : isError || !data ? (
            <p role="alert" className="mt-lg">
              Diesen KI-Schnitt gibt es nicht (mehr).
            </p>
          ) : data.status === 'ready' && data.version !== null ? (
            <FinishedVideoBlock project={data} />
          ) : (
            <ProjectBody key={data.id} project={data} />
          )}
        </div>
      </div>
    </div>
  );
}
