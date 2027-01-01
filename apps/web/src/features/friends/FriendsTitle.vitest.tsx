import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';

import { FriendsTitle } from './FriendsTitle';

it('nennt die Testphase neben der Überschrift, nicht darin', () => {
  render(<FriendsTitle />);
  expect(screen.getByRole('heading', { level: 1, name: 'Grünerator Friends' })).toBeInTheDocument();
  expect(screen.getByText('Testphase')).toBeInTheDocument();
});
