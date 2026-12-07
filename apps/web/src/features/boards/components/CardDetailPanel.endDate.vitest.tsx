import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { renderWithProviders } from '../../../test-utils';
import { FIELD_IDS } from '../types';

import { CardDetailPanel } from './CardDetailPanel';

import type { CellValue, Row } from '../types';

vi.mock('./CardComments', () => ({ CardComments: () => null }));
vi.mock('./CardFiles', () => ({ CardFiles: () => null }));
vi.mock('./CardActivity', () => ({ CardActivity: () => null }));

function renderPanel(cells: Record<string, CellValue>, showEndDate: boolean) {
  const row: Row = {
    id: 'r1',
    cells: { [FIELD_IDS.TITLE]: 'Plakatierung', ...cells },
    createdBy: 'u1',
    createdAt: '2026-06-01T10:00:00Z',
  };
  const onUpdateCell = vi.fn();
  const utils = renderWithProviders(
    <CardDetailPanel
      row={row}
      fields={[]}
      open
      onOpenChange={() => {}}
      onUpdateCell={onUpdateCell}
      onUpdateRow={() => {}}
      onDelete={() => {}}
      onUpdateField={() => {}}
      showEndDate={showEndDate}
    />
  );
  return { ...utils, onUpdateCell };
}

// WCAG 2.5.7: the end a Gantt bar's resize handle sets can be set without dragging.
describe('CardDetailPanel end date (#6306)', () => {
  it('sets the end with a date picker, not before the due date', async () => {
    const { user, onUpdateCell } = renderPanel({ [FIELD_IDS.DUE_DATE]: '2026-06-21' }, true);

    await user.click(screen.getByRole('button', { name: 'Ende Datum wählen' }));
    expect(await screen.findByRole('button', { name: /20\. Juni 2026/ })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: /25\. Juni 2026/ }));

    expect(onUpdateCell).toHaveBeenCalledWith('r1', FIELD_IDS.END_DATE, '2026-06-25');
  });

  it('removes a set end', async () => {
    const { user, onUpdateCell } = renderPanel(
      { [FIELD_IDS.DUE_DATE]: '2026-06-21', [FIELD_IDS.END_DATE]: '2026-06-25' },
      false
    );

    await user.click(screen.getByRole('button', { name: 'Ende 25. Juni 2026' }));
    await user.click(await screen.findByRole('button', { name: 'Ende entfernen' }));

    expect(onUpdateCell).toHaveBeenCalledWith('r1', FIELD_IDS.END_DATE, null);
  });

  it('stays out of boards without a Gantt view', () => {
    renderPanel({ [FIELD_IDS.DUE_DATE]: '2026-06-21' }, false);
    expect(screen.queryByRole('button', { name: /^Ende/ })).not.toBeInTheDocument();
  });
});
