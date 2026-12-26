/**
 * /studio/ki-schnitt — like the reel Grünerator: drop the files, nothing else
 * to fill in. Videos become the cut (a clip in which hardly anything is said
 * turns into b-roll on its own), pictures can be shown, audio becomes music.
 * Below, the person's earlier KI-Schnitte.
 */
import {
  VIDEO_AI_HIGHLIGHT_LIMITS,
  VIDEO_AI_LIMITS,
  type VideoAiProjectListItem,
  type VideoAiStatus,
  videoAiHighlightTreeUnits,
  videoAiTreeUnits,
} from '@gruenerator/contracts';
import { formatRelativeTime } from '@gruenerator/shared/utils';
import {
  Button,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  UploadZone,
  useAnnouncement,
} from '@gruenerator/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Film, Image, Loader2, Music, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { PiFilmSlate } from 'react-icons/pi';
import { Link, useLocation, useNavigate } from 'react-router-dom';

import { KeytermsField, useKeyterms } from './KeytermsField';
import {
  createProject,
  defaultRole,
  isActive,
  listProjects,
  projectsQueryKey,
  STATUS_SHORT,
  uploadMaterial,
  type UploadedMaterial,
} from './videoAiApi';

import PageContainer from '@/components/common/PageContainer';
import ErrorBoundary from '@/components/ErrorBoundary';
import { useDocumentTitle } from '@/components/hooks/useDocumentTitle';
import { getToolGradient } from '@/config/toolTheme';
import { videoStartFiles } from '@/features/video/videoStartState';

const ACCEPT = {
  'video/mp4': ['.mp4', '.m4v'],
  'video/quicktime': ['.mov'],
  'video/webm': ['.webm'],
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
  'image/webp': ['.webp'],
  'audio/mpeg': ['.mp3'],
  'audio/mp4': ['.m4a'],
  'audio/wav': ['.wav'],
  'audio/ogg': ['.ogg', '.opus'],
  'audio/flac': ['.flac'],
};

const HIGHLIGHT_ACCEPT = {
  'video/mp4': ['.mp4', '.m4v'],
  'video/quicktime': ['.mov'],
  'video/webm': ['.webm'],
};

const TAB = 'h-auto min-h-8 min-w-0 px-sm whitespace-normal sm:whitespace-nowrap';

const ICON = { video: Film, image: Image, audio: Music } as const;

interface Pending {
  key: string;
  name: string;
  progress: number;
}

/** The running steps as a bar: the server knows the step, not a percentage. */
const RUNNING_STEP: Partial<Record<VideoAiStatus, { step: number; label: string }>> = {
  queued: { step: 0, label: 'Wartet' },
  analyzing: { step: 1, label: 'Wird gesichtet' },
  cutting: { step: 2, label: 'Wird geschnitten' },
  designing: { step: 3, label: 'Wird gestaltet' },
};

function ProjectRow({ project, nested }: { project: VideoAiProjectListItem; nested: boolean }) {
  const running = RUNNING_STEP[project.status] ?? null;
  const ended = project.status === 'failed' || project.status === 'cancelled';
  return (
    <li className={`flex items-center gap-md py-xs ${nested ? 'pl-md' : ''}`}>
      <div className="min-w-0 flex-1">
        <Link
          to={`/studio/ki-schnitt/${project.slugSuffix}`}
          className={`block truncate underline-offset-2 hover:underline ${nested ? 'text-sm' : 'font-medium'}`}
        >
          {nested && <span aria-hidden>↳ </span>}
          {project.title}
        </Link>
        {running && (
          <div className="mt-1 flex items-center gap-xs text-xs text-grey-500">
            <div
              role="progressbar"
              aria-label={`Fortschritt von „${project.title}“`}
              aria-valuemin={0}
              aria-valuemax={4}
              aria-valuenow={running.step + 1}
              aria-valuetext={running.label}
              className="h-1 w-24 overflow-hidden rounded-full bg-grey-200 dark:bg-grey-700"
            >
              <div
                className="h-full rounded-full bg-primary-600 transition-[width] duration-500"
                style={{ width: `${((running.step + 1) / 4) * 100}%` }}
              />
            </div>
            {running.label}
          </div>
        )}
        {ended && (
          <p
            className={`text-xs ${project.status === 'failed' ? 'text-red-600 dark:text-red-400' : 'text-grey-500'}`}
          >
            {STATUS_SHORT[project.status]}
          </p>
        )}
      </div>
      <time dateTime={project.createdAt} className="shrink-0 text-xs text-grey-500">
        {formatRelativeTime(project.createdAt, {
          maxDays: 7,
          dateFallback: { day: 'numeric', month: 'short' },
        })}
      </time>
    </li>
  );
}

/** Newest first; a clip cut from a long video sits under that video when it is in the list. */
function groupByParent(projects: readonly VideoAiProjectListItem[]) {
  const listed = new Set(projects.map((p) => p.id));
  const children = new Map<string, VideoAiProjectListItem[]>();
  for (const p of projects) {
    if (p.parentProjectId && listed.has(p.parentProjectId)) {
      children.set(p.parentProjectId, [...(children.get(p.parentProjectId) ?? []), p]);
    }
  }
  return projects
    .filter((p) => !p.parentProjectId || !listed.has(p.parentProjectId))
    .map((p) => ({ project: p, children: children.get(p.id) ?? [] }));
}

function EarlierProjects() {
  const { data } = useQuery({
    queryKey: projectsQueryKey,
    queryFn: listProjects,
    refetchInterval: (query) => (query.state.data?.some((p) => isActive(p.status)) ? 5000 : false),
  });
  if (!data || data.length === 0) return null;
  return (
    <section aria-labelledby="ki-schnitt-earlier" className="w-full max-w-[600px]">
      <h2 id="ki-schnitt-earlier" className="mb-xs text-lg font-semibold text-foreground-heading">
        Deine KI-Schnitte
      </h2>
      <ul className="divide-y divide-grey-200 rounded-xl bg-white/70 px-md dark:divide-grey-700 dark:bg-grey-900/70">
        {groupByParent(data).map(({ project, children }) => (
          <li key={project.id}>
            <ul>
              <ProjectRow project={project} nested={false} />
              {children.map((child) => (
                <ProjectRow key={child.id} project={child} nested />
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Second way in: one long recording, the KI proposes clips. */
function HighlightsStart({ onError }: { onError: (message: string) => void }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [video, setVideo] = useState<UploadedMaterial | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const keyterms = useKeyterms();

  const upload = async (picked: File[]) => {
    const file = picked[0];
    if (!file) return;
    setProgress(0);
    try {
      const material = await uploadMaterial(file, setProgress);
      if ((material.durationSeconds ?? 0) > VIDEO_AI_HIGHLIGHT_LIMITS.maxFootageSeconds) {
        onError(
          `„${file.name}“ ist länger als ${VIDEO_AI_HIGHLIGHT_LIMITS.maxFootageSeconds / 3600} Stunden.`
        );
        return;
      }
      setVideo(material);
    } catch (e) {
      onError(e instanceof Error ? e.message : `„${file.name}“ konnte nicht hochgeladen werden.`);
    } finally {
      setProgress(null);
    }
  };

  const start = useMutation({
    mutationFn: () =>
      createProject({
        mode: 'highlights',
        inputs: video ? [{ mediaId: video.mediaId, role: 'footage' }] : [],
        ...keyterms.body,
      }),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: projectsQueryKey });
      void navigate(`/studio/ki-schnitt/${created.slugSuffix}`);
    },
    onError: (e) => onError(e.message),
  });

  const trees = videoAiHighlightTreeUnits(video?.durationSeconds ?? 0) / 100;

  return (
    <div className="flex flex-col items-center gap-lg">
      <div className="w-full max-w-[600px]">
        <UploadZone
          onFilesSelected={(picked) => void upload(picked)}
          accept={HIGHLIGHT_ACCEPT}
          maxSizeMB={3 * 1024}
          icon={<PiFilmSlate className="size-8" />}
          title="Langes Video auswählen oder hierher ziehen"
          subtitle={`Bis ${VIDEO_AI_HIGHLIGHT_LIMITS.maxFootageSeconds / 3600} Stunden, ein Video`}
          onError={onError}
        />
      </div>
      {progress !== null && (
        <p role="status" className="flex items-center gap-xs text-sm text-grey-500">
          <Loader2 className="size-4 animate-spin" aria-hidden /> Wird hochgeladen … {progress} %
        </p>
      )}
      {video && (
        <ul className="w-full max-w-[600px]" aria-label="Hochgeladenes Video">
          <li className="flex items-center gap-sm rounded-lg bg-white/70 px-md py-xs dark:bg-grey-900/70">
            <Film className="size-4 shrink-0 text-grey-500" aria-hidden />
            <span className="min-w-0 flex-1 truncate">{video.title}</span>
            <Button
              variant="ghost"
              size="icon"
              aria-label={`${video.title} entfernen`}
              onClick={() => setVideo(null)}
            >
              <Trash2 className="size-4" />
            </Button>
          </li>
        </ul>
      )}
      {(video || progress !== null) && <KeytermsField {...keyterms.field} />}
      {video && (
        <div className="flex flex-col items-center gap-xs">
          <Button
            size="lg"
            onClick={() => {
              if (keyterms.check()) start.mutate();
            }}
            disabled={start.isPending}
          >
            {start.isPending && <Loader2 className="mr-xs size-4 animate-spin" aria-hidden />}
            Clips finden
          </Button>
          <p className="text-center text-sm text-grey-500">
            Die Suche kostet {trees.toLocaleString('de-DE')} {trees === 1 ? 'Baum' : 'Bäume'}. Jeden
            Clip, den du schneidest, bezahlst du wie einen KI-Schnitt nach seiner Länge.
          </p>
        </div>
      )}
    </div>
  );
}

function KiSchnittNew() {
  useDocumentTitle('KI-Schnitt – Grünerator');
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [files, setFiles] = useState<UploadedMaterial[]>([]);
  const [pending, setPending] = useState<Pending[]>([]);
  const [error, setError] = useState<string | null>(null);
  const keyterms = useKeyterms();
  useAnnouncement(error ?? '', 'assertive');

  const upload = async (picked: File[]) => {
    setError(null);
    const queue = picked.map((f, i) => ({ file: f, key: `${Date.now()}-${i}-${f.name}` }));
    setPending((p) => [
      ...p,
      ...queue.map(({ file, key }) => ({ key, name: file.name, progress: 0 })),
    ]);
    for (const { file, key } of queue) {
      try {
        const material = await uploadMaterial(file, (progress) =>
          setPending((p) => p.map((x) => (x.key === key ? { ...x, progress } : x)))
        );
        setFiles((list) => [...list, material]);
      } catch (e) {
        setError(
          e instanceof Error ? e.message : `„${file.name}“ konnte nicht hochgeladen werden.`
        );
      } finally {
        setPending((p) => p.filter((x) => x.key !== key));
      }
    }
  };

  // Files picked on /video arrive as router state: upload them right away, once.
  const location = useLocation();
  const [videoStart] = useState(() => videoStartFiles(location.state));
  const videoStartHandled = useRef(false);
  useEffect(() => {
    if (!videoStart || videoStartHandled.current) return;
    videoStartHandled.current = true;
    void upload(videoStart.videoStartFiles);
    void navigate(location.pathname, { replace: true, state: null });
  });

  const videos = files.filter((f) => f.mediaType === 'video');
  const seconds = videos.reduce((sum, f) => sum + (f.durationSeconds ?? 0), 0);
  const trees = videoAiTreeUnits(seconds) / 100;

  const start = useMutation({
    mutationFn: () =>
      createProject({
        inputs: files.map((f) => ({ mediaId: f.mediaId, role: defaultRole(f.mediaType) })),
        ...keyterms.body,
      }),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: projectsQueryKey });
      void navigate(`/studio/ki-schnitt/${created.slugSuffix}`);
    },
    onError: (e) => setError(e.message),
  });

  return (
    <div className="flex flex-col items-center gap-lg pt-xl">
      <div className="text-center">
        <h1 className="mb-xs text-4xl font-semibold text-foreground-heading max-md:text-2xl">
          KI-Schnitt
        </h1>
        <p className="text-lg text-grey-500 dark:text-grey-400">
          Lade dein Rohmaterial hoch — die KI schneidet daraus ein Reel mit Untertiteln.
        </p>
      </div>

      {error && (
        <div className="flex w-full max-w-[600px] items-center justify-between gap-md rounded-lg border border-red-600 bg-red-50 p-md text-red-600 dark:bg-grey-800">
          <span>{error}</span>
          <Button variant="outline" size="sm" onClick={() => setError(null)}>
            Schließen
          </Button>
        </div>
      )}

      <Tabs defaultValue="rohaufnahmen" className="w-full items-center gap-lg">
        {/* Zwei lange Beschriftungen: auf schmalen Bildschirmen umbrechen statt seitlich rollen
            (WCAG 1.4.10). Die Leiste hat ihre feste Höhe unter derselben Variante, sonst bliebe
            sie stehen und der Umbruch liefe heraus. */}
        <TabsList className="max-w-full items-stretch group-data-[orientation=horizontal]/tabs:h-auto">
          <TabsTrigger value="rohaufnahmen" className={TAB}>
            Rohaufnahmen schneiden
          </TabsTrigger>
          <TabsTrigger value="highlights" className={TAB}>
            Aus langem Video Clips finden
          </TabsTrigger>
        </TabsList>
        <TabsContent value="rohaufnahmen" className="flex w-full flex-col items-center gap-lg">
          <div className="w-full max-w-[600px]">
            <UploadZone
              onFilesSelected={(picked) => void upload(picked)}
              accept={ACCEPT}
              multiple
              maxSizeMB={3 * 1024}
              icon={<PiFilmSlate className="size-8" />}
              title="Videos auswählen oder hierher ziehen"
              subtitle={`Bis zu ${VIDEO_AI_LIMITS.maxClips} Videos, zusammen höchstens ${VIDEO_AI_LIMITS.maxFootageSeconds / 60} Minuten, dazu Bilder und Musik`}
              onError={setError}
            />
          </div>

          {(files.length > 0 || pending.length > 0) && (
            <ul className="w-full max-w-[600px] space-y-xs" aria-label="Hochgeladene Dateien">
              {files.map((f) => {
                const Icon = ICON[f.mediaType];
                return (
                  <li
                    key={f.mediaId}
                    className="flex items-center gap-sm rounded-lg bg-white/70 px-md py-xs dark:bg-grey-900/70"
                  >
                    <Icon className="size-4 shrink-0 text-grey-500" aria-hidden />
                    <span className="min-w-0 flex-1 truncate">{f.title}</span>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`${f.title} entfernen`}
                      onClick={() =>
                        setFiles((list) => list.filter((x) => x.mediaId !== f.mediaId))
                      }
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </li>
                );
              })}
              {pending.map((p) => (
                <li
                  key={p.key}
                  className="flex items-center gap-sm rounded-lg bg-white/70 px-md py-xs dark:bg-grey-900/70"
                >
                  <Loader2 className="size-4 shrink-0 animate-spin text-grey-500" aria-hidden />
                  <div className="flex min-h-9 min-w-0 flex-1 flex-col justify-center">
                    <div className="flex justify-between gap-sm">
                      <span className="truncate">{p.name}</span>
                      <span className="shrink-0 text-sm tabular-nums text-grey-500">
                        {p.progress} %
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-grey-200 dark:bg-grey-700">
                      <div
                        className="h-full rounded-full bg-primary-500 transition-all duration-300"
                        style={{ width: `${p.progress}%` }}
                      />
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {videos.length > 1 && (
            <p className="w-full max-w-[600px] text-sm text-foreground">
              Aus allen Videos entsteht ein Reel. Am besten nur Aufnahmen zu einem Thema zusammen
              hochladen.
            </p>
          )}

          {(files.length > 0 || pending.length > 0) && <KeytermsField {...keyterms.field} />}

          {videos.length > 0 && (
            <div className="flex flex-col items-center gap-xs">
              <Button
                size="lg"
                onClick={() => {
                  if (keyterms.check()) start.mutate();
                }}
                disabled={pending.length > 0 || start.isPending}
              >
                {start.isPending && <Loader2 className="mr-xs size-4 animate-spin" aria-hidden />}
                Schnitt starten
              </Button>
              <p className="text-center text-sm text-grey-500">
                Kostet {trees.toLocaleString('de-DE')} {trees === 1 ? 'Baum' : 'Bäume'} · Du
                bekommst eine Benachrichtigung, wenn er fertig ist.
              </p>
            </div>
          )}
        </TabsContent>
        <TabsContent value="highlights" className="w-full">
          <HighlightsStart onError={setError} />
        </TabsContent>
      </Tabs>

      <EarlierProjects />
    </div>
  );
}

export default function KiSchnittNewPage() {
  return (
    <ErrorBoundary>
      <PageContainer gradient bgClassName={getToolGradient('reels-untertitel')}>
        <KiSchnittNew />
      </PageContainer>
    </ErrorBoundary>
  );
}
