/**
 * /studio/ki-schnitt/:slug — one KI-Schnitt: progress while the worker runs,
 * then the preview (the editor app in player-only mode) with everything that can
 * be put right about the cut beside it, the finished video, what was cut out
 * and the versions.
 */
import { type VideoAiProjectDto, type VideoAiStatus } from '@gruenerator/contracts';
import { extractSlugSuffix } from '@gruenerator/shared/utils';
import { Button, useAnnouncement } from '@gruenerator/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Circle, CircleAlert, Loader2, TriangleAlert, X } from 'lucide-react';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';

import { CaptionLookPicker } from './CaptionLookPicker';
import { CaptionSentences } from './CaptionSentences';
import { ClipPager, ClipRatings } from './ClipPager';
import { CorrectionSection } from './CorrectionSection';
import { FinishedVideoBlock } from './FinishedVideoBlock';
import { isPortrait } from './format';
import { HookTitleField } from './HookTitleField';
import KiSchnittHighlights from './KiSchnittHighlights';
import { OmittedList } from './OmittedList';
import { ProjectTitle } from './ProjectTitle';
import { useCaptionDrafts } from './useCaptionDrafts';
import { useProjectStore } from './useProjectStore';
import {
  applyOps,
  cancelProject,
  getProject,
  handOff,
  isActive,
  projectHasRunningRender,
  projectQueryKey,
  projectsQueryKey,
  removeProject,
  retryProject,
  selectVersion,
  STATUS_LABEL,
} from './videoAiApi';

import PageContainer from '@/components/common/PageContainer';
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

function isTimeMessage(data: unknown): data is { type: 'videoai:time'; seconds: number } {
  if (typeof data !== 'object' || data === null) return false;
  const d = data as { type?: unknown; seconds?: unknown };
  return d.type === 'videoai:time' && typeof d.seconds === 'number';
}

function Preview({ project, onTime }: { project: VideoAiProjectDto; onTime: (s: number) => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== frame.current?.contentWindow)
        return;
      if (isTimeMessage(event.data)) onTime(event.data.seconds);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [onTime]);
  return (
    <iframe
      ref={frame}
      key={project.version}
      title={`Vorschau von „${project.title}“, Version ${project.version ?? ''}`}
      src={`/videoeditor/app/?ki=${project.id}&v=${project.version ?? 1}&ansicht=vorschau`}
      className={`block w-full rounded-xl border-0 bg-black ${isPortrait(project) ? 'aspect-[9/16] max-h-[70dvh]' : 'aspect-video'}`}
      allow="autoplay; fullscreen"
    />
  );
}

/** A finished cut: preview on the left, what can be changed about it beside it. */
function ReadyCut({ project, trash }: { project: VideoAiProjectDto; trash: ReactNode }) {
  const id = useId();
  const navigate = useNavigate();
  const [time, setTime] = useState(0);
  const { scope, store, baseVersion } = useProjectStore(project);
  const captions = useCaptionDrafts(project);
  const onError = (error: Error) => toast.error(error.message);

  const hookTitle = useMutation({
    scope,
    mutationFn: (text: string) =>
      applyOps(project.id, {
        baseVersion: baseVersion(),
        ops: [{ kind: 'set_hook_title', text }],
      }),
    onSuccess: store,
    onError,
  });
  const choose = useMutation({
    scope,
    mutationFn: (v: number) => selectVersion(project.id, v),
    onSuccess: store,
    onError,
  });
  const toEditor = useMutation({
    scope,
    mutationFn: () => handOff(project.id),
    onSuccess: (next) => {
      store(next);
      void navigate(
        `/studio/videoeditor?ki=${project.id}${next.version === null ? '' : `&v=${next.version}`}`
      );
    },
    onError,
  });

  const hookVariants = project.edl?.hookTitleVariants ?? [];
  const currentHook = project.edl?.overlays.find((o) => o.kind === 'titel' && o.preset === 'hook');
  const currentHookText = currentHook?.kind === 'titel' ? currentHook.text : null;
  const captionsShown = project.edl?.captions.enabled !== false;

  return (
    <div className="mt-lg grid gap-lg lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div
        className={`space-y-sm lg:sticky lg:top-lg lg:self-start ${isPortrait(project) ? 'mx-auto w-full max-w-sm' : ''}`}
      >
        <Preview project={project} onTime={setTime} />
        {project.handedOff && (
          <>
            <Button
              className="w-full"
              onClick={() => toEditor.mutate()}
              disabled={toEditor.isPending}
            >
              Im Editor weiterbearbeiten
            </Button>
            <p className="text-xs text-muted-foreground">
              Der KI-Schnitt liegt im Editor. Änderungen machst du jetzt dort.
            </p>
          </>
        )}
      </div>

      <div className="min-w-0 space-y-lg">
        {!project.handedOff && (
          <>
            <CorrectionSection project={project} time={time} />
            {currentHookText !== null && (
              <HookTitleField
                current={currentHookText}
                variants={hookVariants}
                pending={hookTitle.isPending}
                onSave={(text) => hookTitle.mutate(text)}
              />
            )}
            {captionsShown && <CaptionSentences captions={captions} />}
            <CaptionLookPicker project={project} />
          </>
        )}

        <FinishedVideoBlock
          project={project}
          onEditor={() => toEditor.mutate()}
          editorPending={toEditor.isPending}
          unsavedCaptions={captionsShown && captions.changed.length > 0}
        />

        {project.warnings.length > 0 && (
          <section aria-labelledby={`${id}-warn`}>
            <h2 id={`${id}-warn`} className="sr-only">
              Hinweise zum Material
            </h2>
            <div className="flex gap-xs rounded-lg bg-amber-50 p-sm text-sm text-amber-700 dark:bg-amber-950 dark:text-amber-300">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              <ul className="space-y-1">
                {project.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          </section>
        )}
        {project.rationale && <p className="text-sm text-grey-500">{project.rationale}</p>}
        {project.parentProjectId && (
          <ClipRatings parentId={project.parentProjectId} currentId={project.id} />
        )}

        <OmittedList project={project} />

        {project.versions.length > 1 && (
          <section aria-labelledby={`${id}-versions`} className="space-y-xs">
            <h2 id={`${id}-versions`} className="text-lg font-semibold text-foreground-heading">
              Versionen
            </h2>
            <ol className="space-y-1 text-sm">
              {[...project.versions].reverse().map((v) => (
                <li key={v.version} className="flex min-h-6 items-center">
                  {v.version === project.version ? (
                    <span className="font-medium">
                      {v.version}. {v.summary} (angezeigt)
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="min-h-6 text-left underline underline-offset-2 disabled:opacity-60"
                      onClick={() => choose.mutate(v.version)}
                      disabled={project.handedOff || choose.isPending}
                    >
                      {v.version}. {v.summary}
                    </button>
                  )}
                </li>
              ))}
            </ol>
          </section>
        )}

        {trash}
      </div>
    </div>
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

  return <ReadyCut project={project} trash={trash} />;
}

export default function KiSchnittProjectPage() {
  const { slug = '' } = useParams();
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

  return (
    // Room at the end, so the floating Support button covers none of the last actions.
    <PageContainer maxWidth="lg" gradient={false} className="pb-28">
      <div className="flex min-h-8 items-center justify-between gap-md">
        <Link
          to={
            data?.parentProjectId
              ? `/studio/ki-schnitt/${data.parentProjectId}`
              : '/studio/ki-schnitt'
          }
          className="text-sm text-grey-500 hover:underline"
        >
          {data?.parentProjectId ? '← Zu den Vorschlägen' : '← Alle KI-Schnitte'}
        </Link>
        {data?.parentProjectId && <ClipPager parentId={data.parentProjectId} currentId={data.id} />}
      </div>
      {isLoading ? (
        <p role="status" className="mt-lg">
          Wird geladen …
        </p>
      ) : isError || !data ? (
        <p role="alert" className="mt-lg">
          Diesen KI-Schnitt gibt es nicht (mehr).
        </p>
      ) : (
        <>
          {/* Keyed: paging to another clip must not carry unsaved edits along. */}
          <ProjectTitle key={`title-${data.id}`} project={data} />
          <ProjectBody key={data.id} project={data} />
        </>
      )}
    </PageContainer>
  );
}
