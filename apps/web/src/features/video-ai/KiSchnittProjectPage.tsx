/**
 * /studio/ki-schnitt/:slug — one KI-Schnitt: progress while the worker runs, a
 * question when the material holds several topics, then the cut screen;
 * `/teilen` holds the finished video and the post texts.
 */
import { type VideoAiProjectDto } from '@gruenerator/contracts';
import { extractSlugSuffix } from '@gruenerator/shared/utils';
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
  cn,
  ConfirmDialogProvider,
  useAnnouncement,
  useIsNarrowerThan,
} from '@gruenerator/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';

import { CutScreen } from './cut/CutScreen';
import { textButton } from './cut/styles';
import { EndedScreen } from './EndedScreen';
import KiSchnittHighlights from './KiSchnittHighlights';
import { ProgressScreen } from './ProgressScreen';
import { ProjectHeader, type ProjectStep } from './ProjectHeader';
import { projectPrice } from './projectPrice';
import { ShareScreen } from './ShareScreen';
import { ThemesScreen } from './ThemesScreen';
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

/** What stopping costs. The API gives the trees back only for a cut that has not started. */
function cancelNotice(project: VideoAiProjectDto): string {
  const keeps = 'Deine Videos bleiben da.';
  // One price may cover several reels; stopping one of them does not cost it again.
  const trees = `${projectPrice(project) ?? 'Die Bäume für diesen Upload'} bekommst du`;
  if (project.status !== 'queued') {
    return `${keeps} ${trees} nicht zurück, der KI-Schnitt läuft schon.`;
  }
  // The reels of one upload share a price: it depends on the others whether it comes back.
  if (project.themes) return keeps;
  return `${keeps} ${trees} zurück, solange der KI-Schnitt noch nicht läuft.`;
}

/** Everything before there is a cut. */
function BeforeCut({ project, compact }: { project: VideoAiProjectDto; compact: boolean }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { store, refetch } = useProjectStore(project);
  const onError = (error: Error) => toast.error(error.message);
  const active = isActive(project.status);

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
  // "Nochmal versuchen" disappears with its screen: the focus moves on to the progress.
  const progress = useRef<HTMLElement>(null);
  const retried = retry.isSuccess && active;
  useEffect(() => {
    if (retried) progress.current?.focus();
  }, [retried]);
  // "Abbrechen" is gone as well once it worked.
  const ended = useRef<HTMLHeadingElement>(null);
  const stopped = cancel.isSuccess && project.status === 'cancelled';
  useEffect(() => {
    if (stopped) ended.current?.focus();
  }, [stopped]);
  const remove = useMutation({
    mutationFn: () => removeProject(project.id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: projectsQueryKey });
      void navigate('/studio/ki-schnitt');
    },
    onError,
  });

  useAnnouncement(active ? STATUS_LABEL[project.status] : '', 'polite');

  const asking = project.status === 'ready' && project.themes && !project.chosenThemeIds;
  const cancelButton = active && (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <button
          type="button"
          className={cn(textButton, compact ? 'min-h-12 w-full justify-center' : 'min-h-11')}
          disabled={cancel.isPending}
        >
          Abbrechen
        </button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>KI-Schnitt abbrechen?</AlertDialogTitle>
          {/* Not `useConfirm`: the cut can start while this is open, and then the answer changes. */}
          <AlertDialogDescription>{cancelNotice(project)}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Weiterlaufen lassen</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={() => cancel.mutate()}>
            Ja, abbrechen
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
  return (
    <>
      <ProjectHeader
        project={project}
        current={asking ? 'material' : 'schnitt'}
        compact={compact}
        actions={!compact && cancelButton}
      />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {active ? (
          <ProgressScreen project={project} compact={compact} focusRef={progress} />
        ) : project.status !== 'ready' ? (
          <EndedScreen
            project={project}
            focusRef={ended}
            onRetry={() => retry.mutate()}
            retrying={retry.isPending}
            onRemove={() => remove.mutate()}
            removing={remove.isPending}
          />
        ) : asking && project.themes ? (
          <ThemesScreen project={project} themes={project.themes} compact={compact} />
        ) : (
          <KiSchnittHighlights
            project={project}
            compact={compact}
            onRemove={() => remove.mutate()}
          />
        )}
      </div>
      {compact && cancelButton && (
        <div className="flex-none px-5 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {cancelButton}
        </div>
      )}
    </>
  );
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

  if (data && data.version !== null && step !== 'teilen') {
    // Keyed: paging to another clip must not carry unsaved edits along.
    return (
      <ConfirmDialogProvider>
        <CutScreen key={data.id} project={data} step={step} />
      </ConfirmDialogProvider>
    );
  }
  return (
    <div ref={root} className="flex h-dvh min-h-0 flex-col bg-background text-foreground">
      {isLoading ? (
        <p role="status" className="p-lg">
          Wird geladen …
        </p>
      ) : isError || !data ? (
        <p role="alert" className="p-lg">
          Diesen KI-Schnitt gibt es nicht (mehr).
        </p>
      ) : data.version !== null ? (
        <>
          <ProjectHeader project={data} current="teilen" compact={compact} />
          <div className="min-h-0 flex-1 overflow-y-auto">
            <ShareScreen key={data.id} project={data} compact={compact} />
          </div>
        </>
      ) : (
        <BeforeCut key={data.id} project={data} compact={compact} />
      )}
    </div>
  );
}
