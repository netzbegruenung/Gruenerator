import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { DEFAULT_FIELDS } from '../utils/boardDefaults';

import { CardCustomFields } from './CardCustomFields';

import type { Field, Row } from '../types';

const custom: Field[] = [
  { id: 'field-budget-abc', name: 'Budget', type: 'number', typeOptions: {}, order: 20 },
  {
    id: 'field-prio-def',
    name: 'Priorität',
    type: 'singleSelect',
    typeOptions: { options: [{ id: 'opt-hoch', name: 'Hoch', color: '#f00' }] },
    order: 21,
  },
  { id: 'field-ok-ghi', name: 'Freigegeben', type: 'checkbox', typeOptions: {}, order: 22 },
];

const row: Row = { id: 'row-1', cells: {}, createdBy: 'u', createdAt: '2026-12-21' };

function setup() {
  const onUpdateCell = vi.fn();
  render(
    <CardCustomFields
      fields={[...DEFAULT_FIELDS, ...custom]}
      row={row}
      onUpdateCell={onUpdateCell}
      rowClassName=""
      labelClassName=""
    />
  );
  return onUpdateCell;
}

describe('CardCustomFields', () => {
  it('renders only the custom fields, not the system ones', () => {
    setup();
    expect(screen.getByLabelText('Budget')).toBeTruthy();
    expect(screen.getByLabelText('Priorität')).toBeTruthy();
    expect(screen.queryByLabelText('Titel')).toBeNull();
    expect(screen.queryByLabelText('Wiederholung')).toBeNull();
  });

  it('writes edited values into the card cell', () => {
    const onUpdateCell = setup();
    const budget = screen.getByLabelText('Budget');
    fireEvent.change(budget, { target: { value: '120' } });
    fireEvent.blur(budget);
    fireEvent.change(screen.getByLabelText('Priorität'), { target: { value: 'opt-hoch' } });
    fireEvent.click(screen.getByLabelText('Freigegeben'));

    expect(onUpdateCell).toHaveBeenCalledWith('row-1', 'field-budget-abc', 120);
    expect(onUpdateCell).toHaveBeenCalledWith('row-1', 'field-prio-def', 'opt-hoch');
    expect(onUpdateCell).toHaveBeenCalledWith('row-1', 'field-ok-ghi', true);
  });
});
