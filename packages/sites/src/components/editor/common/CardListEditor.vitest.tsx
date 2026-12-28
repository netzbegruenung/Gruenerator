import { type SiteBlock } from '@gruenerator/contracts';
import { decodeSiteDraft } from '@gruenerator/contracts/site-ydoc';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { blocksOf } from '../../../draft/testDoc';
import { renderWithDraft } from '../../../test/renderWithDraft';

import { CardListEditor } from './CardListEditor';

const tile = (n: number) => ({ id: `a${n}`, text: `Aktion ${n}`, link: '', imageUrl: '' });
const page = (count: number): SiteBlock[] => [
  { id: 'hero', type: 'hero' },
  { id: 'act', type: 'actions', items: Array.from({ length: count }, (_, i) => tile(i + 1)) },
];
const cardIds = (ydoc: Parameters<typeof decodeSiteDraft>[0]) => {
  const block = blocksOf(decodeSiteDraft(ydoc)).find((b) => b.id === 'act');
  return block && 'items' in block ? block.items.map((item) => item.id) : [];
};

describe('CardListEditor', () => {
  it('adds cards up to the type limit and names them by kind', () => {
    renderWithDraft(
      <CardListEditor blockId="act" type="actions" kind="Aktion">
        {(id) => <span>{id}</span>}
      </CardListEditor>,
      { blocks: page(6) }
    );
    expect(screen.getByRole('button', { name: 'Aktion hinzufügen' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Mehr zu: Aktion 1' })).toBeEnabled();
    expect(screen.getByText('a6')).toBeInTheDocument();
  });

  it('adds, moves and removes a card', async () => {
    const { ydoc, user } = renderWithDraft(
      <CardListEditor blockId="act" type="actions" kind="Aktion">
        {(id) => <span>{id}</span>}
      </CardListEditor>,
      { blocks: page(2) }
    );
    await user.click(screen.getByRole('button', { name: 'Mehr zu: Aktion 1' }));
    await user.click(screen.getByRole('menuitem', { name: 'Nach unten' }));
    expect(cardIds(ydoc)).toEqual(['a2', 'a1']);
    await user.click(screen.getByRole('button', { name: 'Mehr zu: Aktion 2' }));
    await user.click(screen.getByRole('menuitem', { name: 'Löschen' }));
    expect(cardIds(ydoc)).toEqual(['a2']);
    await user.click(screen.getByRole('button', { name: 'Aktion hinzufügen' }));
    expect(cardIds(ydoc)).toHaveLength(2);
  });
});
