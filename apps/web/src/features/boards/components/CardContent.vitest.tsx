import { describe, expect, it, vi } from 'vitest';

import { fireEvent, renderWithProviders, screen, waitFor } from '../../../test-utils';
import { FIELD_IDS } from '../types';

import { CardContent } from './CardContent';

import type { Field, Row } from '../types';

const fields: Field[] = [];

const row: Row = {
  id: 'r1',
  cells: { [FIELD_IDS.TITLE]: 'Pressemitteilung schreiben' },
  createdBy: 'u1',
  createdAt: '2026-10-01T10:00:00Z',
};

function renderCard() {
  const onCardClick = vi.fn();
  const onRenameCard = vi.fn();
  renderWithProviders(
    <CardContent row={row} fields={fields} onCardClick={onCardClick} onRenameCard={onRenameCard} />
  );
  return { onCardClick, title: screen.getByText('Pressemitteilung schreiben') };
}

describe('CardContent title clicks', () => {
  // The title fills most of a Kanban card. Swallowing its single click left
  // the card unopenable from the place people actually click.
  it('opens the card on a single click on the title', async () => {
    const { onCardClick, title } = renderCard();
    fireEvent.click(title, { detail: 1 });
    await waitFor(() => expect(onCardClick).toHaveBeenCalledTimes(1));
    expect(onCardClick).toHaveBeenCalledWith(row);
  });

  it('renames instead of opening on a double click', async () => {
    const { onCardClick, title } = renderCard();
    fireEvent.click(title, { detail: 1 });
    fireEvent.click(title, { detail: 2 });
    fireEvent.doubleClick(title);
    expect(await screen.findByRole('textbox', { name: 'Titel bearbeiten' })).toBeTruthy();
    await new Promise((r) => setTimeout(r, 400));
    expect(onCardClick).not.toHaveBeenCalled();
  });
});
