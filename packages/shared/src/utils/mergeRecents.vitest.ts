import { describe, expect, it } from 'vitest';

import { mergeRecents } from './mergeRecents.js';

const source = (dates: number[], hasMore = false) => ({
  items: dates,
  dateOf: (date: number) => date,
  hasMore,
});
const shown = (merged: ReturnType<typeof mergeRecents<number, number>>) =>
  merged.items.map((entry) => `${entry.source}:${entry.item}`);

describe('mergeRecents', () => {
  it('mixes both sources by date', () => {
    const merged = mergeRecents(source([9, 5, 1]), source([7, 3]));
    expect(shown(merged)).toEqual(['chat:9', 'row:7', 'chat:5', 'row:3', 'chat:1']);
    expect(merged.loadNext).toBeNull();
  });

  it('ends at the oldest loaded entry of a source that has more', () => {
    const merged = mergeRecents(source([9, 5], true), source([7, 3, 2]));
    expect(shown(merged)).toEqual(['chat:9', 'row:7', 'chat:5']);
    expect(merged.loadNext).toBe('chat');
  });

  it('asks for the rows when those run out first', () => {
    const merged = mergeRecents(source([9, 5]), source([7], true));
    expect(shown(merged)).toEqual(['chat:9', 'row:7']);
    expect(merged.loadNext).toBe('row');
  });

  it('shows one source alone', () => {
    expect(shown(mergeRecents(source([2, 1]), source([])))).toEqual(['chat:2', 'chat:1']);
  });
});
