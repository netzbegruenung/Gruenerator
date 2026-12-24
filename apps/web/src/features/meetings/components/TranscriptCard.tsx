import { type Meeting } from '@gruenerator/contracts';
import { cn, WidgetCard } from '@gruenerator/ui';
import { useEffect, useRef } from 'react';
import { PiChatText } from 'react-icons/pi';

import { formatPosition } from '../formatMeeting';
import { speakerName } from '../people';

import { markColors } from './SearchResults';

export function TranscriptCard({
  meeting: { transcript, voices },
  target,
}: {
  meeting: Meeting;
  /** The segment a search hit leads to; a new object goes there again. */
  target: { segment: number } | null;
}) {
  const listRef = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const row = target && listRef.current?.children[target.segment];
    if (!(row instanceof HTMLElement)) return;
    const isCalm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    row.scrollIntoView({ block: 'center', behavior: isCalm ? 'auto' : 'smooth' });
    row.focus({ preventScroll: true });
  }, [target]);

  return (
    <WidgetCard icon={PiChatText} title="Transkript">
      <ol ref={listRef} className="m-0 flex list-none flex-col gap-3 p-0">
        {transcript.map(({ start, voice, text }, i) => (
          <li
            key={i}
            tabIndex={target?.segment === i ? -1 : undefined}
            className={cn(
              'flex gap-3 text-base leading-normal outline-none',
              target?.segment === i && `-mx-2 rounded-md px-2 py-1 ${markColors}`
            )}
          >
            <span
              className={cn(
                'w-11 shrink-0 text-sm leading-6 max-md:hidden',
                target?.segment !== i && 'text-muted-foreground'
              )}
            >
              {formatPosition(start)}
            </span>
            <div className="min-w-0 flex-1 break-words">
              <strong className="block">{speakerName(voices, voice)}</strong>
              {text}
            </div>
          </li>
        ))}
      </ol>
    </WidgetCard>
  );
}
