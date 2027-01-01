import { describe, expect, it } from 'vitest';

import { friendAreas } from './friendLayout';

const rows = (areas: string) => areas.split(/"\s*"/).map((r) => r.replaceAll('"', '').split(' '));

describe('friendAreas', () => {
  it('kennt jede Karte genau einmal als Rechteck, in jedem Zustand', () => {
    for (const friendId of ['assistenz', 'social'] as const)
      for (const cardCount of friendId === 'social' ? [2, 3] : [3, 4])
        for (const on of [true, false])
          for (const big of [true, false])
            for (const tall of friendId === 'social' ? [true, false] : [false])
              for (const adjusting of [true, false])
                for (const messages of [true, false]) {
                  if (!messages && (on || adjusting)) continue;
                  const grid = rows(
                    friendAreas(friendId, { on, big, tall, adjusting, cardCount, messages })
                  );
                  expect(grid.every((r) => r.length === 6)).toBe(true);
                  const names = [...new Set(grid.flat())].sort();
                  const cards =
                    friendId === 'social'
                      ? ['keywords', 'trends', 'lvposts'].slice(0, cardCount)
                      : ['themen', 'wichtig', 'gruene', 'landesverbaende'].slice(0, cardCount);
                  expect(names).toEqual(
                    [...cards, ...(on ? ['main'] : []), ...(messages ? ['messages'] : [])].sort()
                  );
                  for (const name of names) {
                    const hit = grid.flatMap((r, y) =>
                      r.flatMap((c, x) => (c === name ? [[x, y]] : []))
                    );
                    const xs = hit.map(([x]) => x!);
                    const ys = hit.map(([, y]) => y!);
                    const size =
                      (Math.max(...xs) - Math.min(...xs) + 1) *
                      (Math.max(...ys) - Math.min(...ys) + 1);
                    expect(hit).toHaveLength(size);
                  }
                }
  });
});
