import { expect, it, vi } from 'vitest';

import WolkeTab from './WolkeTab';

import { renderWithProviders, screen } from '@/test-utils';

vi.mock('@gruenerator/wolke', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSharedWithMeLinks: () => ({
    data: [
      {
        link: { id: 'x', label: 'Texte' },
        sharedByUserId: 'u2',
        sharedByName: 'Kim',
        groupId: 'g1',
        groupName: 'Team',
        sharedAt: '2026-12-01T00:00:00Z',
      },
    ],
  }),
}));
vi.mock('../hooks/useAntragsgruenSites', () => ({ useAntragsgruenSites: () => ({}) }));
vi.mock('../hooks/useNuudelPolls', () => ({ useNuudelPolls: () => ({}) }));
vi.mock('@/features/wolke/components/WolkeFolders', () => ({ default: () => <h2>Ordner</h2> }));

it('keeps the folders shared by others below the own ones', () => {
  renderWithProviders(<WolkeTab />);
  expect(screen.getAllByRole('heading').map((heading) => heading.textContent)).toEqual([
    'Ordner',
    'Mit mir geteilt',
  ]);
  expect(screen.getByText('Texte')).toBeInTheDocument();
  expect(screen.getByText(/geteilt von Kim/)).toBeInTheDocument();
});
