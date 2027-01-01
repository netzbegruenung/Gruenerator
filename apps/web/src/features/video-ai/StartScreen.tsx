/** One place to drop everything, and below it what the person cut before. */
import { type VideoAiProjectListItem, type VideoAiStatus } from '@gruenerator/contracts';
import { formatRelativeTime } from '@gruenerator/shared/utils';
import { cn } from '@gruenerator/ui';
import { useQuery } from '@tanstack/react-query';
import { Play } from 'lucide-react';
import { useDropzone } from 'react-dropzone';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';

import { ClipStill } from './ClipStill';
import { line, primaryButton } from './cut/styles';
import { formatTime } from './format';
import { FilePicker } from './material/FilePicker';
import { MATERIAL_ACCEPT, MAX_FILE_MB } from './material/useMaterial';
import { isActive, listProjects, projectsQueryKey } from './videoAiApi';

import SidebarToggle from '@/components/layout/SidebarToggle/SidebarToggle';

/** The running steps as a bar: the server knows the step, not a percentage. */
const RUNNING_STEP: Partial<Record<VideoAiStatus, { step: number; label: string }>> = {
  queued: { step: 0, label: 'Startet gleich' },
  analyzing: { step: 1, label: 'Wird angesehen' },
  cutting: { step: 2, label: 'Wird geschnitten' },
  designing: { step: 3, label: 'Bekommt Untertitel und Titel' },
};

function ProjectCard({ project, compact }: { project: VideoAiProjectListItem; compact: boolean }) {
  const running = RUNNING_STEP[project.status] ?? null;
  const when = formatRelativeTime(project.createdAt, {
    maxDays: 7,
    dateFallback: { day: 'numeric', month: 'short' },
  });
  const facts =
    project.status === 'failed'
      ? 'Hat nicht geklappt'
      : project.status === 'cancelled'
        ? 'Abgebrochen'
        : project.needsAnswer
          ? 'Wartet auf deine Antwort'
          : project.seconds
            ? formatTime(project.seconds)
            : null;
  return (
    <li>
      <Link
        to={`/studio/ki-schnitt/${project.slugSuffix}`}
        className={cn(
          'flex items-center gap-4 rounded-[20px] hover:bg-hover-alt',
          !compact && cn('border p-3', line)
        )}
      >
        <ClipStill
          projectId={project.id}
          still={project.stillRef ?? null}
          className={cn('flex-none rounded-xl', compact ? 'h-28 w-[63px]' : 'h-36 w-[81px]')}
        />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <strong className={cn('line-clamp-2', compact ? 'text-[17px]' : 'text-lg')}>
            {project.title}
          </strong>
          {running ? (
            <>
              <span className="text-muted-foreground">{running.label}</span>
              <span
                role="progressbar"
                aria-label={`Fortschritt von „${project.title}“`}
                aria-valuemin={0}
                aria-valuemax={4}
                aria-valuenow={running.step + 1}
                aria-valuetext={running.label}
                className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-grey-200 dark:bg-grey-700"
              >
                <span
                  className="block h-full rounded-full bg-primary-600 transition-[width] duration-500 motion-reduce:transition-none dark:bg-primary-400"
                  style={{ width: `${((running.step + 1) / 4) * 100}%` }}
                />
              </span>
            </>
          ) : (
            <span className="text-muted-foreground">
              {facts && (
                <span
                  className={cn(
                    project.status === 'failed' && 'text-red-600 dark:text-red-400',
                    project.needsAnswer && 'font-bold text-primary-600 dark:text-primary-200'
                  )}
                >
                  {facts}
                </span>
              )}
              {facts && ' · '}
              <time dateTime={project.createdAt}>{when}</time>
            </span>
          )}
        </span>
      </Link>
    </li>
  );
}

function EarlierProjects({ compact }: { compact: boolean }) {
  const { data } = useQuery({
    queryKey: projectsQueryKey,
    queryFn: listProjects,
    refetchInterval: (query) => (query.state.data?.some((p) => isActive(p.status)) ? 5000 : false),
  });
  if (!data || data.length === 0) return null;
  return (
    <section aria-labelledby="ki-schnitt-earlier" className="flex w-full flex-col gap-4">
      <h2
        id="ki-schnitt-earlier"
        className={cn('m-0 font-semibold', compact ? 'text-xl' : 'text-[22px]')}
      >
        Deine Schnitte
      </h2>
      <ul className={cn('grid gap-4', !compact && 'grid-cols-2')}>
        {data.map((project) => (
          <ProjectCard key={project.id} project={project} compact={compact} />
        ))}
      </ul>
    </section>
  );
}

export function StartScreen({
  onFiles,
  compact,
  waiting,
  onResume,
}: {
  onFiles: (files: File[]) => void;
  compact: boolean;
  /** Files already picked for a cut that has not started. */
  waiting: number;
  onResume: () => void;
}) {
  const { getRootProps, isDragActive } = useDropzone({
    accept: MATERIAL_ACCEPT,
    maxSize: MAX_FILE_MB * 1024 * 1024,
    noClick: true,
    noKeyboard: true,
    onDrop: (files, rejected) => {
      const first = rejected[0];
      if (first) {
        toast.error(
          first.errors.some((e) => e.code === 'file-too-large')
            ? `„${first.file.name}“ ist größer als 3 GB.`
            : `„${first.file.name}“ ist kein Video, Bild oder Ton, das hier geht.`
        );
      }
      if (files.length > 0) onFiles(files);
    },
  });
  return (
    <>
      <header className="flex flex-none items-center gap-1 px-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-1.5 md:hidden">
        <SidebarToggle variant="ghost" />
        {compact && (
          <h1 className="m-0 min-w-0 flex-1 truncate pr-11 text-center text-[17px] font-semibold">
            KI-Schnitt
          </h1>
        )}
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div
          className={cn(
            'mx-auto flex w-full max-w-[920px] flex-col items-center',
            compact ? 'gap-8 px-5 pt-4 pb-10' : 'gap-10 px-6 pt-[72px] pb-16'
          )}
        >
          {!compact && <h1 className="m-0 text-[44px] leading-tight font-semibold">KI-Schnitt</h1>}
          <div
            {...getRootProps()}
            role="group"
            aria-label="Neuer Schnitt"
            className={cn(
              'flex w-full flex-col items-center rounded-[28px] border-[1.5px] bg-primary-50 dark:bg-hover-alt',
              isDragActive ? 'border-primary-500' : 'border-primary-100 dark:border-grey-700',
              compact ? 'gap-[30px] px-5 pt-10 pb-7' : 'gap-6 px-8 pt-12 pb-11'
            )}
          >
            <div aria-hidden className="relative h-[150px] w-[220px]">
              <span className="absolute top-[18px] left-3.5 h-32 w-18 -rotate-13 rounded-xl bg-primary-200" />
              <span className="absolute top-[18px] right-3.5 h-32 w-18 rotate-13 rounded-xl bg-primary-300" />
              <span className="absolute top-0 left-[68px] flex h-[149px] w-[84px] items-center justify-center rounded-[14px] bg-primary-600 text-white">
                <Play className="size-8 fill-current" />
                <span className="absolute inset-x-3 bottom-3 h-1.5 rounded-full bg-white/80" />
              </span>
            </div>
            <FilePicker
              onFiles={onFiles}
              className={cn(
                primaryButton,
                'cursor-pointer bg-primary-600 text-white hover:bg-primary-700',
                compact ? 'w-full' : 'text-lg'
              )}
            >
              Videos auswählen
            </FilePicker>
            {!compact && (
              <p className="text-muted-foreground">
                oder hierher ziehen. Einzelne Clips oder ein langer Mitschnitt.
              </p>
            )}
            {waiting > 0 && (
              <button
                type="button"
                onClick={onResume}
                className="min-h-11 cursor-pointer font-bold text-primary-600 underline-offset-4 hover:underline dark:text-primary-200"
              >
                Weiter mit {waiting === 1 ? 'deiner Datei' : `deinen ${waiting} Dateien`}
              </button>
            )}
          </div>
          <EarlierProjects compact={compact} />
        </div>
      </div>
    </>
  );
}
