import { cn, useAnnouncement } from '@gruenerator/ui';

import { formatElapsed } from '../../transkription/hooks/useElapsedTime';

/** Red dot, state and time of a running recording. */
export function RecordingClock({
  label,
  seconds,
  isLive,
}: {
  label: string;
  seconds: number;
  isLive: boolean;
}) {
  useAnnouncement(label);
  return (
    <div className="py-2 text-center">
      <span
        aria-hidden
        className={cn(
          'inline-block size-4 rounded-full bg-red-600 dark:bg-red-500',
          isLive ? 'animate-pulse motion-reduce:animate-none' : 'opacity-40'
        )}
      />
      <p className="m-0 mt-2 text-2xl font-semibold">{label}</p>
      <p className="m-0 mt-1 text-[40px] leading-tight tabular-nums">{formatElapsed(seconds)}</p>
    </div>
  );
}
