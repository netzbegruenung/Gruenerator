/** What the worker is doing: the clips it has really seen, and the steps. */
import { type VideoAiProjectDto, type VideoAiStatus } from '@gruenerator/contracts';
import { cn } from '@gruenerator/ui';
import { Check } from 'lucide-react';
import { type RefObject } from 'react';

import { ClipStill } from './ClipStill';

const PHASE: Partial<Record<VideoAiStatus, number>> = { analyzing: 0, cutting: 1, designing: 2 };
const MAX_CARDS = 5;

function Step({ state, children }: { state: 'done' | 'running' | 'open'; children: string }) {
  return (
    <li
      aria-current={state === 'running' ? 'step' : undefined}
      className={cn(
        'flex items-center gap-3.5 text-[19px]',
        state === 'running' && 'font-bold',
        state === 'open' && 'text-muted-foreground'
      )}
    >
      <span
        aria-hidden
        className={cn(
          'flex size-[30px] flex-none items-center justify-center rounded-full',
          state === 'done' && 'bg-primary-600 text-white',
          state === 'running' &&
            'animate-spin border-4 border-primary-200 border-t-primary-600 motion-reduce:animate-none dark:border-grey-700 dark:border-t-primary-400',
          state === 'open' && 'border-2 border-grey-300 dark:border-grey-600'
        )}
      >
        {state === 'done' && <Check className="size-[18px]" />}
      </span>
      {children}
    </li>
  );
}

export function ProgressScreen({
  project,
  compact,
  focusRef,
}: {
  project: VideoAiProjectDto;
  compact: boolean;
  focusRef: RefObject<HTMLElement | null>;
}) {
  const videos = project.inputs.filter((i) => i.role === 'footage' || i.role === 'broll');
  const seen = project.analysedClipIds ?? [];
  const skipped = project.skippedClips ?? [];
  const phase = PHASE[project.status] ?? -1;
  const highlights = project.brief.mode === 'highlights';
  const looked = seen.length + skipped.length;

  const steps = [
    videos.length > 1 && phase === 0
      ? `Wird angesehen, ${Math.min(looked + 1, videos.length)} von ${videos.length}`
      : phase > 0
        ? 'Angesehen'
        : 'Wird angesehen',
    ...(highlights
      ? ['Clips werden gesucht']
      : ['Szenen werden geschnitten', 'Untertitel und Titel']),
  ];

  // The clip seen last is the big one; the next one waits beside it as an empty card.
  const usable = videos.filter((v) => !skipped.some((s) => s.clipId === v.id));
  const newest = Math.max(0, usable.map((v) => seen.includes(v.id)).lastIndexOf(true));
  const first = Math.max(0, Math.min(newest + 2, usable.length) - MAX_CARDS);
  const shown = usable.slice(first, first + MAX_CARDS);
  const big = newest - first;

  return (
    <div className={cn('flex min-h-full', compact ? 'flex-col' : 'h-full gap-5 pr-5 pb-5 pl-2')}>
      <div
        aria-hidden
        className={cn(
          'flex items-center justify-center',
          compact
            ? 'h-[290px] flex-none gap-1.5 px-3'
            : 'min-w-0 flex-[1_1_700px] gap-2.5 rounded-[28px] bg-hover-alt px-[26px] py-[22px]'
        )}
      >
        {shown.map((video, i) => (
          <ClipStill
            key={video.id}
            projectId={project.id}
            still={seen.includes(video.id) ? video.id : null}
            className={cn(
              'rounded-2xl',
              i === big
                ? 'aspect-[9/16] h-[93%] max-h-[640px] flex-none rounded-[22px] shadow-lg'
                : 'h-[46%] max-h-[330px] max-w-[150px] min-w-0 flex-1'
            )}
          />
        ))}
      </div>
      <section
        ref={focusRef}
        tabIndex={-1}
        aria-label="Stand"
        className={cn(
          'flex flex-col outline-none',
          compact ? 'gap-6 px-6 pt-6 pb-4' : 'w-[440px] flex-none justify-center gap-9 px-7 pb-18'
        )}
      >
        <ol className="flex flex-col gap-5">
          {steps.map((label, i) => (
            <Step key={label} state={i < phase ? 'done' : i === phase ? 'running' : 'open'}>
              {label}
            </Step>
          ))}
        </ol>
        <p className="text-[17px] text-muted-foreground">
          Du kannst die Seite schließen, wir melden uns.
        </p>
        {skipped.map(({ clipId, reason }) => (
          <p key={clipId} className="rounded-[18px] bg-hover-alt px-5 py-[18px] text-[17px]">
            <strong className="break-words">
              {project.inputs.find((i) => i.id === clipId)?.title ?? 'Eine Datei'}
            </strong>{' '}
            ist nicht dabei. {reason} Der Schnitt läuft weiter.
          </p>
        ))}
      </section>
    </div>
  );
}
