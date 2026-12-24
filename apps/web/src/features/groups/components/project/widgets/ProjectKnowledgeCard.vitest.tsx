import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { axe, renderWithProviders } from '../../../../../test-utils';
import { type WidgetPlacement, WidgetPlacementContext } from '../../ProjectCardHeader';

import { ProjectKnowledgeCard } from './ProjectKnowledgeCard';
import { type ProjectWidgetData } from './ProjectWidget';

const project = vi.hoisted(() => ({ canShare: false, isSystem: false, isAdmin: true }));
vi.mock('../ProjectContext', () => ({ useProject: () => project }));
vi.mock('../../ProjectInstructionsCard', () => ({
  ProjectInstructionsCard: () => <h2>Anweisungen</h2>,
}));
vi.mock('../../ProjectRecipesCard', () => ({ ProjectRecipesCard: () => <h2>Rezepte</h2> }));

const onShowMembers = vi.fn();
const invite = { onEmail: vi.fn(), onCopyLink: vi.fn() };

const setup = (data: Partial<ProjectWidgetData> = {}, placement: WidgetPlacement = 'side') =>
  renderWithProviders(
    <WidgetPlacementContext value={placement}>
      <ProjectKnowledgeCard
        data={
          {
            fileItems: [{ key: 'a' }],
            recipeItems: [],
            onShowMembers,
            invite,
            ...data,
          } as unknown as ProjectWidgetData
        }
        onDiscuss={null}
      />
    </WidgetPlacementContext>
  );

describe('ProjectKnowledgeCard', () => {
  beforeEach(() => {
    project.isSystem = false;
    vi.clearAllMocks();
  });

  it('lists members first, without numbers', async () => {
    const { user, container } = setup();
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual([
      'Mitglieder',
      'Anweisungen',
      'Kontext',
      'Rezepte',
    ]);
    expect(container).not.toHaveTextContent(/\d/);
    expect(await axe(container)).toHaveNoViolations();
    await user.click(screen.getByRole('button', { name: 'Mitglieder ansehen' }));
    expect(onShowMembers).toHaveBeenCalled();
  });

  it('invites from the row without opening the member list', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: 'Einladen' }));
    await user.click(screen.getByRole('menuitem', { name: 'Per E-Mail einladen' }));
    expect(invite.onEmail).toHaveBeenCalled();
    expect(onShowMembers).not.toHaveBeenCalled();
  });

  it('hides „Einladen“ from people who may not invite', () => {
    setup({ invite: null });
    expect(screen.getByRole('button', { name: 'Mitglieder ansehen' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Einladen' })).toBeNull();
  });

  it('leaves members out of the system project', () => {
    project.isSystem = true;
    setup();
    expect(screen.queryByText('Mitglieder')).toBeNull();
  });

  it('shows members as a plain row on the phone; inviting happens behind it', () => {
    const { container } = setup({}, 'list');
    expect(screen.getByRole('button', { name: 'Mitglieder' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Einladen' })).toBeNull();
    expect(container).not.toHaveTextContent(/\d/);
  });
});
