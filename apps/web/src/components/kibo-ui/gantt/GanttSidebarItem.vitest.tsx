import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { renderWithProviders } from '../../../test-utils';

import { GanttSidebarItem } from './index';

const feature = {
  id: 'card-1',
  name: 'Plakate drucken',
  startAt: new Date(2026, 11, 1),
  endAt: new Date(2026, 11, 3),
  status: { id: 'open', name: 'Offen', color: '#888888' },
};

describe('GanttSidebarItem', () => {
  it.each([
    ['Enter', 'Enter'],
    ['Space', ' '],
  ])('opens the card with %s, like any button', (_name, key) => {
    const onSelectItem = vi.fn();
    renderWithProviders(<GanttSidebarItem feature={feature} onSelectItem={onSelectItem} />);
    const item = screen.getByRole('button', { name: /Plakate drucken/ });
    const event = fireEvent.keyDown(item, { key });
    expect(onSelectItem).toHaveBeenCalledWith('card-1');
    if (key === ' ') expect(event).toBe(false);
  });
});
