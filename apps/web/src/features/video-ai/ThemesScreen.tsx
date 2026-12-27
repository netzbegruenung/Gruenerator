/** "In deinen Videos stecken zwei Themen": which of them becomes a reel. */
import { type VideoAiProjectDto, type VideoAiTheme } from '@gruenerator/contracts';
import { Button, cn } from '@gruenerator/ui';
import { useMutation } from '@tanstack/react-query';
import { Check, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

import { ClipStill } from './ClipStill';
import { primaryButton, secondaryButton } from './cut/styles';
import { formatTime } from './format';
import { SkippedClips } from './SkippedClips';
import { useProjectStore } from './useProjectStore';
import { chooseThemes } from './videoAiApi';

const NUMBERS = ['zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn'];
const MAX_PICTURES = 5;

function ThemeCard({
  project,
  theme,
  chosen,
  compact,
  onToggle,
}: {
  project: VideoAiProjectDto;
  theme: VideoAiTheme;
  chosen: boolean;
  compact: boolean;
  onToggle: () => void;
}) {
  const videos = theme.clipIds.length;
  return (
    <button
      type="button"
      aria-pressed={chosen}
      onClick={onToggle}
      className={cn(
        'flex cursor-pointer flex-col gap-[18px] rounded-[26px] border-[3px] bg-background p-3.5 text-left',
        chosen ? 'border-primary-500' : 'border-grey-200 dark:border-grey-700'
      )}
    >
      <span className={cn('flex w-full gap-2', compact ? 'h-28' : 'h-[230px]')}>
        {theme.clipIds.slice(0, MAX_PICTURES).map((clipId) => (
          <ClipStill
            key={clipId}
            projectId={project.id}
            still={clipId}
            className="h-full w-0 flex-1 rounded-[14px]"
          />
        ))}
      </span>
      <span className="flex w-full items-start gap-4 px-1.5 pb-1">
        <span className="flex min-w-0 flex-1 flex-col gap-1.5">
          <span
            className={cn(
              'font-[Raleway] leading-tight font-semibold',
              compact ? 'text-[19px]' : 'text-2xl'
            )}
          >
            {theme.title}
          </span>
          <span className="text-[17px]">„{theme.quote}“</span>
          <span className="text-[15px] text-muted-foreground">
            {videos === 1 ? '1 Video' : `${videos} Videos`}, etwa {formatTime(theme.seconds)}
          </span>
        </span>
        <span
          aria-hidden
          className={cn(
            'flex size-8 flex-none items-center justify-center rounded-full border-2',
            chosen
              ? 'border-primary-600 bg-primary-600 text-white'
              : 'border-grey-400 text-transparent'
          )}
        >
          <Check className="size-5" />
        </span>
      </span>
    </button>
  );
}

export function ThemesScreen({
  project,
  themes,
  compact,
}: {
  project: VideoAiProjectDto;
  themes: readonly VideoAiTheme[];
  compact: boolean;
}) {
  const navigate = useNavigate();
  const { refetch } = useProjectStore(project);
  const [chosen, setChosen] = useState<readonly string[]>(() =>
    themes.filter((t) => t.matchesBrief).map((t) => t.id)
  );
  const start = useMutation({
    mutationFn: (together: boolean) =>
      chooseThemes(project.id, {
        themeIds: together ? themes.map((t) => t.id) : [...chosen],
        together,
      }),
    onSuccess: async ({ projects }) => {
      await refetch();
      // Several reels run side by side: the overview shows them all.
      if (projects.length > 1) void navigate('/studio/ki-schnitt');
    },
    onError: (e) => toast.error(e.message),
  });
  return (
    <div
      className={cn(
        'flex min-h-full flex-col',
        compact ? 'gap-5 px-5 pt-3 pb-6' : 'items-center justify-center gap-10 px-10 pt-6 pb-18'
      )}
    >
      <h2
        className={cn(
          'm-0 leading-tight font-semibold',
          compact ? 'text-[27px]' : 'text-center text-[38px]'
        )}
      >
        In deinen Videos stecken {NUMBERS[themes.length - 2] ?? themes.length} Themen
      </h2>
      <div className="grid w-full max-w-[980px] grid-cols-[repeat(auto-fit,minmax(min(320px,100%),1fr))] gap-6 max-md:gap-4">
        {themes.map((theme) => (
          <ThemeCard
            key={theme.id}
            project={project}
            theme={theme}
            compact={compact}
            chosen={chosen.includes(theme.id)}
            onToggle={() =>
              setChosen((list) =>
                list.includes(theme.id) ? list.filter((id) => id !== theme.id) : [...list, theme.id]
              )
            }
          />
        ))}
      </div>
      <SkippedClips project={project} className="w-full max-w-[980px]" />
      <div className={cn('flex gap-3', compact ? 'mt-auto flex-col' : 'items-center')}>
        <Button
          className={primaryButton}
          disabled={chosen.length === 0 || start.isPending}
          onClick={() => start.mutate(false)}
        >
          {start.isPending && (
            <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden />
          )}
          {chosen.length === 0
            ? 'Wähl ein Thema'
            : chosen.length === 1
              ? 'Reel schneiden'
              : `${chosen.length} Reels schneiden`}
        </Button>
        <button
          type="button"
          disabled={start.isPending}
          onClick={() => start.mutate(true)}
          className={cn(secondaryButton, 'font-bold text-primary-600 dark:text-primary-200')}
        >
          Alles in ein Reel
        </button>
      </div>
    </div>
  );
}
