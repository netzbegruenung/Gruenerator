/**
 * Die beiden Auswahlfelder im Landesverband-Reiter sind das gemeinsame `Select`
 * aus `@gruenerator/ui` (#6576): „Allgemeines Rezept ergänzen" hängt ein Rezept
 * an die Liste und zeigt danach wieder „Rezept wählen …", die Reichweite einer
 * Vorgabe trägt weiter die gespeicherten Werte `members`/`lgs`.
 */
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { renderWithProviders, screen, within } from '../../../test-utils';

import LandesverbandTab from './LandesverbandTab';

const mutation = { mutate: vi.fn(), isPending: false, isError: false };
const idle = { data: undefined, isPending: false, isError: false };

const skills = [
  { mention: 'pm-berlin', title: 'PM Berlin', ownedByLv: true, lvNote: null },
  { mention: 'pressemitteilung', title: 'Pressemitteilung', ownedByLv: false, lvNote: null },
  { mention: 'rede', title: 'Rede', ownedByLv: false, lvNote: null },
];

vi.mock('@/features/landesverband-admin/hooks/useLandesverbandAdmin', () => ({
  useMyLandesverbandAdminScopes: () => ({
    data: [{ id: 'berlin', name: 'Berlin', assigned: true }],
  }),
  useLandesverbandSkills: () => ({ data: skills, isPending: false, isError: false }),
  useLandesverbandContent: () => idle,
  useLandesverbandDetail: () => idle,
  useLandesverbandRecipeSections: () => idle,
  useLandesverbandRecipeShares: () => idle,
  useReplaceLandesverbandSpokespeople: () => mutation,
  useSetLandesverbandRecipeNote: () => mutation,
  useSetLandesverbandRecipeSection: () => mutation,
  useSetLandesverbandSkillHidden: () => mutation,
  useToggleLandesverbandRecipeShare: () => mutation,
  useUpdateLandesverbandSituation: () => mutation,
}));

vi.mock('@gruenerator/chat', () => ({ useUserLandesverbaende: () => ({ lvIds: [] }) }));
vi.mock('./NotebookPrioritiesSection', () => ({ default: () => null }));

beforeAll(() => {
  // jsdom lacks the pointer-capture API Radix Select calls when opening.
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.scrollIntoView ??= () => {};
});

describe('LandesverbandTab selects', () => {
  it('adds a general recipe and resets the picker to its placeholder', async () => {
    const user = userEvent.setup();
    renderWithProviders(<LandesverbandTab />);

    const picker = screen.getByRole('combobox', { name: 'Allgemeines Rezept wählen' });
    expect(picker).toHaveTextContent('Rezept wählen …');

    await user.click(picker);
    await user.click(await screen.findByRole('option', { name: 'Pressemitteilung' }));

    expect(screen.getByText('Pressemitteilung')).toBeInTheDocument();
    const after = screen.getByRole('combobox', { name: 'Allgemeines Rezept wählen' });
    expect(after).toHaveTextContent('Rezept wählen …');

    await user.click(after);
    const listbox = await screen.findByRole('listbox');
    expect(within(listbox).queryByRole('option', { name: 'Pressemitteilung' })).toBeNull();
    expect(within(listbox).getByRole('option', { name: 'Rede' })).toBeInTheDocument();
  });
});
