import { describe, expect, it } from 'vitest';

import { BASE_DRAFT, blocksOf } from '../../draft/testDoc';

import { blockForChange } from './SiteAssistant';

const blocks = blocksOf(BASE_DRAFT);
const card = { id: 'card-1' };
const withCard = {
  ...BASE_DRAFT,
  pages: [{ ...BASE_DRAFT.pages[0]!, blocks: [{ ...blocks[0]!, id: 'tiles', items: [card] }] }],
} as unknown as typeof BASE_DRAFT;

describe('blockForChange', () => {
  it('takes the first id that is a block', () => {
    expect(blockForChange(BASE_DRAFT, ['nope', blocks[1]!.id, blocks[0]!.id])).toBe(blocks[1]!.id);
  });

  it('maps a card to the block holding it', () => {
    expect(blockForChange(withCard, ['card-1'])).toBe('tiles');
  });

  it('finds nothing for page ids or unknown ids', () => {
    expect(blockForChange(BASE_DRAFT, [BASE_DRAFT.pages[0]!.id, 'x'])).toBeNull();
  });
});
