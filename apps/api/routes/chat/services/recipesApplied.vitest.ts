import { expect, it, vi } from 'vitest';

import { createRecipeAnnouncer } from './recipesApplied.js';

const insta = { mention: 'instagram', title: 'Instagram', source: 'system' as const };
const presse = {
  mention: 'pressemitteilung',
  title: 'Pressemitteilung',
  source: 'system' as const,
};

it('sends the whole list, once per change', () => {
  const send = vi.fn();
  const announce = createRecipeAnnouncer({ send });
  announce(undefined);
  announce([]);
  expect(send).not.toHaveBeenCalled();
  announce([insta]);
  announce([{ ...insta }]);
  announce([presse]);
  expect(send.mock.calls).toEqual([
    ['recipes_applied', { recipes: [insta] }],
    ['recipes_applied', { recipes: [presse] }],
  ]);
});
