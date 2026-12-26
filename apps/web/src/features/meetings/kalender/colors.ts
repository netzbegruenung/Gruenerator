/**
 * The colours of the calendars, one `--calendar-<name>` token of index.css each. The names are
 * stored, here and later on the server, so they never change.
 */
export const CALENDAR_COLORS = [
  'red',
  'orange',
  'yellow',
  'green',
  'teal',
  'blue',
  'indigo',
  'purple',
  'pink',
  'rose',
  'brown',
  'olive',
  'grey',
] as const;
export type CalendarColor = (typeof CALENDAR_COLORS)[number];

export const COLOR_NAMES: Record<CalendarColor, string> = {
  red: 'Rot',
  orange: 'Orange',
  yellow: 'Gelb',
  green: 'Grün',
  teal: 'Türkis',
  blue: 'Blau',
  indigo: 'Indigo',
  purple: 'Violett',
  pink: 'Pink',
  rose: 'Altrosa',
  brown: 'Braun',
  olive: 'Oliv',
  grey: 'Schiefergrau',
};

export const colorValue = (color: CalendarColor): string => `var(--calendar-${color})`;

/** The kinds of entry have a colour of their own, which nobody else gets by itself. */
export const KIND_COLORS = {
  recording: 'green',
  poll: 'purple',
  card: 'yellow',
  event: 'brown',
  'google-calendar': 'blue',
  'microsoft-calendar': 'rose',
  // Each subscribed calendar is given one of the others.
  subscription: 'teal',
} as const satisfies Record<string, CalendarColor>;

const RESERVED: CalendarColor[] = ['green', 'purple', 'yellow', 'brown', 'blue', 'rose'];
/** What is given to projects and subscriptions, neighbours in the list far apart. */
const AUTOMATIC: CalendarColor[] = (
  ['indigo', 'orange', 'teal', 'pink', 'olive', 'red', 'grey'] satisfies CalendarColor[]
).filter((color) => !RESERVED.includes(color));

/**
 * A colour for each of the calendars `ids`, the ticked ones in the order of the sidebar.
 * Those in `holding` keep theirs, so no colour changes on screen. One ticked anew takes its
 * former colour if that is free, else one nobody has, else the one used least.
 * `taken` are colours in use by others.
 */
export function assignColors(
  ids: string[],
  colors: Readonly<Record<string, CalendarColor>>,
  holding: ReadonlySet<string>,
  taken: CalendarColor[]
): Record<string, CalendarColor> {
  const uses = new Map<CalendarColor, number>();
  const spend = (color: CalendarColor) => uses.set(color, (uses.get(color) ?? 0) + 1);
  const count = (color: CalendarColor) => uses.get(color) ?? 0;
  taken.forEach(spend);
  const given: Record<string, CalendarColor> = {};
  const give = (id: string, color: CalendarColor) => {
    given[id] = color;
    spend(color);
  };
  const isHeld = (id: string) => holding.has(id) && !!colors[id];
  for (const id of ids) if (isHeld(id)) give(id, colors[id]!);
  // Of the free ones, rather one that no unticked calendar would like back.
  const kept = new Set(Object.values(colors));
  for (const id of ids) {
    if (isHeld(id)) continue;
    const former = colors[id];
    if (former && count(former) === 0) {
      give(id, former);
      continue;
    }
    const least = Math.min(...AUTOMATIC.map(count));
    const free = AUTOMATIC.filter((color) => count(color) === least);
    give(id, free.find((color) => !kept.has(color)) ?? free[0]!);
  }
  return given;
}
