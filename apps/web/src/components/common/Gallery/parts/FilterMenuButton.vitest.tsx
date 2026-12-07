import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { renderWithProviders } from '../../../../test-utils';

import { FilterMenuButton } from './FilterMenuButton';

const base = {
  label: 'Sortieren',
  menuLabel: 'Sortierung',
  value: 'neu',
  options: [{ id: 'neu', label: 'Neueste' }],
  onChange: () => {},
  icon: <span />,
};

describe('FilterMenuButton', () => {
  // The primary-coloured dot is aria-hidden: without this the active filter is
  // shown by colour alone (WCAG 1.4.1).
  it('names an active filter in the accessible name', () => {
    renderWithProviders(<FilterMenuButton {...base} active />);
    expect(screen.getByRole('button', { name: 'Sortieren, Filter aktiv' })).toBeTruthy();
  });

  it('keeps the plain name when no filter is active', () => {
    renderWithProviders(<FilterMenuButton {...base} active={false} />);
    expect(screen.getByRole('button', { name: 'Sortieren' })).toBeTruthy();
  });
});
