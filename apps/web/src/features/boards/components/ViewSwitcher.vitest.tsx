import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@gruenerator/ui';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { DEFAULT_KANBAN_VIEW } from '../utils/boardDefaults';

import { ViewSwitcher } from './ViewSwitcher';

const noop = () => {};

function setup(props: { onEditFields?: () => void; entriesOnly?: boolean }) {
  render(
    <DropdownMenu open>
      <DropdownMenuTrigger>Menü</DropdownMenuTrigger>
      <DropdownMenuContent>
        <ViewSwitcher
          views={[DEFAULT_KANBAN_VIEW]}
          activeViewId={DEFAULT_KANBAN_VIEW.id}
          onViewChange={noop}
          onAddView={noop}
          onDeleteView={noop}
          {...props}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

describe('ViewSwitcher', () => {
  it('offers the fields next to the closed view submenu', () => {
    const onEditFields = vi.fn();
    setup({ onEditFields });
    expect(screen.getByRole('menuitem', { name: /^Ansicht:/ })).toBeTruthy();
    expect(screen.queryByRole('menuitem', { name: 'Tabelle hinzufügen' })).toBeNull();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Felder …' }));
    expect(onEditFields).toHaveBeenCalledTimes(1);
  });

  it('keeps one fields entry in the flat menu of the app', () => {
    setup({ onEditFields: noop, entriesOnly: true });
    expect(screen.getAllByRole('menuitem', { name: 'Felder …' })).toHaveLength(1);
  });

  it('leaves the fields out for viewers', () => {
    setup({});
    expect(screen.queryByRole('menuitem', { name: 'Felder …' })).toBeNull();
  });
});
