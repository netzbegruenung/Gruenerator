import { type CSSProperties, type ReactNode } from 'react';

import { cn } from '../lib/cn';

const TILE = 'size-11 shrink-0 rounded-xl';
const EUCALYPTUS =
  'bg-secondary-100 text-secondary-700 dark:bg-secondary-800 dark:text-secondary-200';

interface ThumbProps {
  /** Replaces the eucalyptus, e.g. with the colour somebody chose for a project. */
  toneClassName?: string | undefined;
  style?: CSSProperties | undefined;
}

/** A flat tile in light eucalyptus with one motif, nothing else. */
function Tile({
  toneClassName = EUCALYPTUS,
  style,
  children,
}: ThumbProps & { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 44 44"
      fill="currentColor"
      aria-hidden
      focusable="false"
      className={cn(TILE, toneClassName)}
      style={style}
    >
      {children}
    </svg>
  );
}

/** A picture of the entry itself, in the shape of the other tiles. */
export function ImageThumb({ src }: { src: string }) {
  return <img src={src} alt="" className={cn(TILE, 'object-cover')} />;
}

/** Sound. */
export function RecordingThumb(props: ThumbProps) {
  return (
    <Tile {...props}>
      <rect x="11.5" y="18" width="3" height="8" rx="1.5" />
      <rect x="17.5" y="12" width="3" height="20" rx="1.5" />
      <rect x="23.5" y="15" width="3" height="14" rx="1.5" />
      <rect x="29.5" y="19" width="3" height="6" rx="1.5" />
    </Tile>
  );
}

const DAYS = [14, 22, 30];

/** Many days, one of them picked. */
export function PollThumb(props: ThumbProps) {
  return (
    <Tile {...props}>
      {DAYS.map((y) =>
        DAYS.map((x) => {
          const isPicked = x === 22 && y === 22;
          return (
            <circle
              key={`${x}-${y}`}
              cx={x}
              cy={y}
              r={isPicked ? 3.5 : 1.75}
              opacity={isPicked ? 1 : 0.5}
            />
          );
        })
      )}
    </Tile>
  );
}

/** A sheet of a calendar. */
export function CalendarThumb(props: ThumbProps) {
  return (
    <Tile {...props}>
      <path opacity=".5" d="M11 15a3 3 0 0 1 3-3h16a3 3 0 0 1 3 3v3H11z" />
      <path d="M11 20h22v9a3 3 0 0 1-3 3H14a3 3 0 0 1-3-3zm5 3.5v4h5v-4z" fillRule="evenodd" />
    </Tile>
  );
}

/** A receipt, torn off at the bottom. */
export function ExpensesThumb(props: ThumbProps) {
  return (
    <Tile {...props}>
      <path
        opacity=".5"
        d="M13 13a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v20l-3-2.5-3 2.5-3-2.5-3 2.5-3-2.5-3 2.5z"
      />
      <rect x="17" y="16" width="10" height="2.5" rx="1.25" />
      <rect x="17" y="21.5" width="10" height="2.5" rx="1.25" />
    </Tile>
  );
}

/** A folder. */
export function ProjectThumb(props: ThumbProps) {
  return (
    <Tile {...props}>
      <path
        opacity=".5"
        d="M11 16a3 3 0 0 1 3-3h4.6a3 3 0 0 1 2.2 1l1.6 1.8H30a3 3 0 0 1 3 3V24H11z"
      />
      <rect x="11" y="19" width="22" height="12.5" rx="3" />
    </Tile>
  );
}

/** A book with its spine. */
export function NotebookThumb(props: ThumbProps) {
  return (
    <Tile {...props}>
      <path d="M13 14.5a3 3 0 0 1 3-3h1.5v21H16a3 3 0 0 1-3-3z" />
      <path opacity=".5" d="M19.5 11.5H28a3 3 0 0 1 3 3v15a3 3 0 0 1-3 3h-8.5z" />
    </Tile>
  );
}

/** Steps, written down. */
export function RecipeThumb(props: ThumbProps) {
  return (
    <Tile {...props}>
      <rect x="12" y="13.5" width="20" height="3" rx="1.5" />
      <rect x="12" y="20.5" width="20" height="3" rx="1.5" opacity=".5" />
      <rect x="12" y="27.5" width="12" height="3" rx="1.5" opacity=".5" />
    </Tile>
  );
}

/** A shop with its awning. */
export function MarketplaceThumb(props: ThumbProps) {
  return (
    <Tile {...props}>
      <path opacity=".5" d="M14 21h16v9a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 14 30z" />
      <path d="M14.5 11.5h15l3 7a3.4 3.4 0 0 1-7 1 3.5 3.5 0 0 1-7 0 3.4 3.4 0 0 1-7-1z" />
    </Tile>
  );
}

/** Several people. */
export function PeopleThumb(props: ThumbProps) {
  return (
    <Tile {...props}>
      <circle cx="27" cy="22" r="7.5" opacity=".5" />
      <circle cx="17" cy="22" r="7.5" />
    </Tile>
  );
}
