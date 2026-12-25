import { cn } from '@gruenerator/ui';
import { useEffect, useState } from 'react';

const BARS = 40;
const STEP_MS = 120;
/** Without motion it still has to show whether sound arrives. */
const CALM_STEP_MS = 2000;
const SILENT = Array.from({ length: BARS }, () => 0);

/** The last seconds of the recording as bars, from the real level. */
export function Waveform({ readLevel, isPaused }: { readLevel: () => number; isPaused: boolean }) {
  const [levels, setLevels] = useState(SILENT);
  useEffect(() => {
    if (isPaused) return;
    const isCalm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = setInterval(
      () => setLevels((last) => [...last.slice(1), readLevel()]),
      isCalm ? CALM_STEP_MS : STEP_MS
    );
    return () => clearInterval(timer);
  }, [readLevel, isPaused]);
  return (
    <div aria-hidden className="flex h-20 w-full max-w-[480px] items-center justify-between">
      {levels.map((level, i) => (
        <span
          key={i}
          className={cn(
            'w-1 rounded-full',
            isPaused ? 'bg-grey-300 dark:bg-grey-600' : 'bg-primary-600 dark:bg-primary-400'
          )}
          // The root brings quiet speech, around 0.05, into the visible range.
          style={{ height: `${8 + Math.sqrt(Math.min(level, 1)) * 92}%` }}
        />
      ))}
    </div>
  );
}
