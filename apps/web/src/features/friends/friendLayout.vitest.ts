import { describe, expect, it } from 'vitest';

import { friendAreas } from './friendLayout';

const base = { on: true, big: true, adjusting: false, cardCount: 4, messages: true };
const rows = (areas: string) => areas.split(/"\s*"/).map((r) => r.replaceAll('"', '').split(' '));

describe('friendAreas', () => {
  it('stellt die Nachrichten rechts oben neben die große Karte', () => {
    expect(friendAreas('assistenz', base)).toBe(
      '"main main main main messages messages" "main main main main themen themen" "wichtig wichtig gruene gruene landesverbaende landesverbaende"'
    );
  });

  it('gibt den Nachrichten beim Anpassen die erste Zeile', () => {
    expect(rows(friendAreas('social', { ...base, adjusting: true, cardCount: 2 }))[0]).toEqual(
      Array(6).fill('messages')
    );
  });

  it('kennt jede Karte genau einmal als Rechteck, in jedem Zustand', () => {
    for (const friendId of ['assistenz', 'social'] as const)
      for (const cardCount of friendId === 'social' ? [2] : [3, 4])
        for (const on of [true, false])
          for (const big of [true, false])
            for (const adjusting of [true, false])
              for (const messages of [true, false]) {
                if (!messages && (on || adjusting)) continue;
                const grid = rows(
                  friendAreas(friendId, { on, big, adjusting, cardCount, messages })
                );
                expect(grid.every((r) => r.length === 6)).toBe(true);
                const names = [...new Set(grid.flat())].sort();
                const cards =
                  friendId === 'social'
                    ? ['keywords', 'trends']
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
