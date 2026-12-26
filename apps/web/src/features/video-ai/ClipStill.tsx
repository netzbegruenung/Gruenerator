/** A picture of a clip or a sentence from the server, or an icon while there is none. */
import { cn } from '@gruenerator/ui';
import { Film } from 'lucide-react';
import { useState } from 'react';

import { stillUrl } from './videoAiApi';

export function ClipStill({
  projectId,
  still,
  className,
}: {
  projectId: string;
  /** `c1` / `c1.s3`; null = nothing to show yet. */
  still: string | null;
  className?: string;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <span
      aria-hidden
      className={cn(
        'flex items-center justify-center overflow-hidden bg-secondary-100 text-secondary-700 dark:bg-grey-800 dark:text-grey-300',
        className
      )}
    >
      {still === null || failed === still ? (
        <Film className="size-6" />
      ) : (
        // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- onError is a load-failure fallback, not an interaction
        <img
          src={stillUrl(projectId, still)}
          alt=""
          loading="lazy"
          className="size-full object-cover"
          onError={() => setFailed(still)}
        />
      )}
    </span>
  );
}
