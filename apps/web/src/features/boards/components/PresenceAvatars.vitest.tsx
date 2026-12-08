import {
  COLLABORATION_COLORS,
  PresenceAvatars as CollabPresenceAvatars,
} from '@gruenerator/collab';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { contrastRatio } from '../utils/labelColor';

import { PresenceAvatars } from './PresenceAvatars';

function toHex(rgb: string): string {
  const m = /rgb\((\d+), (\d+), (\d+)\)/.exec(rgb);
  if (!m) return rgb;
  return '#' + [m[1], m[2], m[3]].map((v) => Number(v).toString(16).padStart(2, '0')).join('');
}

const users = COLLABORATION_COLORS.map((color, i) => ({
  id: `u${i}`,
  name: `Person ${i}`,
  color,
}));

describe.each([
  ['boards PresenceAvatars', PresenceAvatars],
  ['collab PresenceAvatars', CollabPresenceAvatars],
])('%s: text on collaborator colours', (_name, Component) => {
  it('every avatar picks a text colour that reaches 4.5:1 on its background', () => {
    // The boards component shows at most five, so render the palette in two groups.
    for (const group of [users.slice(0, 5), users.slice(5)]) {
      const { container, unmount } = render(<Component collaborators={group} />);
      const avatars = [...container.querySelectorAll<HTMLElement>('[title^="Person"]')];
      expect(avatars).toHaveLength(group.length);
      for (const el of avatars) {
        const bg = toHex(el.style.backgroundColor);
        const fg = toHex(el.style.color);
        expect(fg, `text colour on ${bg}`).not.toBe('');
        expect(contrastRatio(bg, fg), `${bg} / ${fg}`).toBeGreaterThanOrEqual(4.5);
      }
      unmount();
    }
  });

  it('the +N overflow chip is white on grey-600 (5.9:1), not grey-400 (2.9:1)', () => {
    const { container } = render(<Component collaborators={users} />);
    const chip = [...container.querySelectorAll('div')].filter((d) => d.textContent === '+5').pop();
    expect(chip?.className).toContain('bg-grey-600');
    expect(contrastRatio('#656565', '#ffffff')).toBeGreaterThanOrEqual(4.5);
  });
});
