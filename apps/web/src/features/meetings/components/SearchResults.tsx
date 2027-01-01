import { cn, widgetFrame } from '@gruenerator/ui';
import { Fragment, useId } from 'react';

import { type MeetingHit } from '../meetingSearch';

/** Same light green in both modes, so the dark text on it stays readable. */
export const markColors = 'bg-[#bfe5d3] text-[#1f3f33]';

function Highlighted({ text, ranges }: Pick<MeetingHit, 'text' | 'ranges'>) {
  return (
    <>
      {ranges.map(([from, to], i) => (
        <Fragment key={from}>
          {text.slice(i === 0 ? 0 : ranges[i - 1][1], from)}
          <mark className={cn(markColors, 'rounded-[3px]')}>{text.slice(from, to)}</mark>
        </Fragment>
      ))}
      {text.slice(ranges[ranges.length - 1][1])}
    </>
  );
}

export function SearchResults({
  title,
  hits,
  onSegment,
}: {
  title: string;
  hits: MeetingHit[];
  onSegment: (segment: number) => void;
}) {
  const titleId = useId();
  const row = 'block w-full px-3 py-3 text-left font-[inherit] text-base text-foreground';
  return (
    <section
      aria-labelledby={titleId}
      className={cn('mx-auto w-full max-w-[768px] px-3 py-4', widgetFrame)}
    >
      <h2 id={titleId} className="m-0 px-3 pb-1 font-body text-base font-bold tracking-normal">
        {title}
      </h2>
      <ul className="m-0 list-none p-0">
        {hits.map(({ label, text, ranges, segment }, i) => {
          const content = (
            <>
              <span className="mb-0.5 block text-sm text-muted-foreground">{label}</span>
              <Highlighted text={text} ranges={ranges} />
            </>
          );
          return (
            <li key={i}>
              {segment === null ? (
                <div className={row}>{content}</div>
              ) : (
                <button
                  type="button"
                  onClick={() => onSegment(segment)}
                  className={cn(
                    row,
                    'cursor-pointer rounded-control border-none bg-transparent hover:bg-hover-alt'
                  )}
                >
                  {content}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
