import { expect, it, vi } from 'vitest';

import WolkeTab from './WolkeTab';

import { axe, renderWithProviders, screen } from '@/test-utils';

const remove = vi.hoisted(() => vi.fn());

vi.mock('@gruenerator/wolke', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useShareLinks: () => ({
    data: [
      { id: 'a', label: 'Fotos' },
      { id: 'b', label: 'Texte' },
    ],
  }),
  useSharedWithMeLinks: () => ({ data: [] }),
  useDeleteShareLink: () => ({ mutateAsync: remove, isPending: false }),
}));
vi.mock('../hooks/useAntragsgruenSites', () => ({ useAntragsgruenSites: () => ({}) }));
vi.mock('../hooks/useNuudelPolls', () => ({ useNuudelPolls: () => ({}) }));
vi.mock('@/features/wolke/components/ShareWolkeLinkDialog', () => ({ default: () => null }));

it('only removes the selected Wolke connection after explicit confirmation', async () => {
  const { user, baseElement } = renderWithProviders(<WolkeTab />);
  const trigger = screen.getByRole('button', { name: 'Verbindung zu „Texte“ entfernen' });
  await user.click(trigger);
  expect(
    screen.getByRole('alertdialog', { name: 'Verbindung zu „Texte“ entfernen?' })
  ).toHaveAccessibleDescription(/Dateien bleiben in der Wolke/);
  expect(await axe(baseElement)).toHaveNoViolations();
  await user.click(screen.getByRole('button', { name: 'Abbrechen' }));
  expect(remove).not.toHaveBeenCalled();

  await user.click(trigger);
  await user.click(screen.getByRole('button', { name: 'Entfernen' }));
  expect(remove).toHaveBeenCalledExactlyOnceWith('b');
});
