import { describe, expect, it } from 'vitest';

import { assignColors, CALENDAR_COLORS, KIND_COLORS, type CalendarColor } from './colors';

const ids = (count: number) => Array.from({ length: count }, (_, index) => `p${index}`);
const none = new Set<string>();
const fixed = new Set<CalendarColor>(Object.values(KIND_COLORS).filter((c) => c !== 'teal'));
/** What the automatic assignment has to give away. */
const POOL = CALENDAR_COLORS.filter((color) => !fixed.has(color));

describe('assignColors', () => {
  it('holds the eight names the server will store', () => {
    for (const name of ['red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink']) {
      expect(CALENDAR_COLORS).toContain(name);
    }
  });

  it('gives every calendar its own colour while the palette lasts, never a fixed one', () => {
    const given = Object.values(assignColors(ids(POOL.length), {}, none, []));
    expect(new Set(given).size).toBe(POOL.length);
    expect(given.filter((color) => fixed.has(color))).toEqual([]);
  });

  it('then takes the colour used least', () => {
    const given = Object.values(assignColors(ids(POOL.length * 2), {}, none, []));
    for (const color of POOL) expect(given.filter((other) => other === color)).toHaveLength(2);
  });

  it('keeps what is held, also for one that comes later in the sidebar', () => {
    const given = assignColors(['new', 'held'], { held: 'indigo' }, new Set(['held']), []);
    expect(given.held).toBe('indigo');
    expect(given.new).not.toBe('indigo');
  });

  it('gives a former colour back unless somebody has it by now', () => {
    expect(assignColors(['a'], { a: 'brown' }, none, [])).toEqual({ a: 'brown' });
    const given = assignColors(['b', 'a'], { a: 'brown', b: 'brown' }, new Set(['b']), []);
    expect(given.b).toBe('brown');
    expect(given.a).not.toBe('brown');
  });

  it('avoids the colours taken by others', () => {
    const taken = POOL.slice(0, -1);
    expect(assignColors(['a'], {}, none, taken)).toEqual({ a: POOL.at(-1) });
    expect(assignColors(['a'], { a: POOL[0]! }, none, taken)).toEqual({ a: POOL.at(-1) });
  });
});
