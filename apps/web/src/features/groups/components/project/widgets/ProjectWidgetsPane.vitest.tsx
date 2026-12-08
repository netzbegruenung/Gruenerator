import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { axe, renderWithProviders } from '../../../../../test-utils';

import { ProjectWidgetsPane } from './ProjectWidgetsPane';

describe('ProjectWidgetsPane', () => {
  it('moves widgets between the lists without dragging', async () => {
    const onChange = vi.fn();
    const { user, container } = renderWithProviders(
      <ProjectWidgetsPane
        visible={['anweisungen', 'inhalte']}
        hidden={['gedaechtnis']}
        onChange={onChange}
        onReset={null}
      />
    );
    const sidebar = screen.getByRole('region', { name: /In der Seitenleiste/ });
    const more = screen.getByRole('region', { name: /Weitere Widgets/ });
    expect(within(sidebar).getByText('Anweisungen')).toBeInTheDocument();
    expect(within(more).getByText('Gedächtnis')).toBeInTheDocument();
    // Hidden AI widgets keep working, and the list says so.
    expect(within(more).getByText(/wirken in Chats weiter/)).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: 'Gedächtnis zur Seitenleiste hinzufügen' })
    );
    expect(onChange).toHaveBeenLastCalledWith({
      visible: ['anweisungen', 'inhalte', 'gedaechtnis'],
      hidden: [],
    });

    await user.click(
      screen.getByRole('button', { name: 'Anweisungen aus der Seitenleiste nehmen' })
    );
    expect(onChange).toHaveBeenLastCalledWith({
      visible: ['inhalte'],
      hidden: ['gedaechtnis', 'anweisungen'],
    });

    expect(
      screen.queryByRole('button', { name: 'Standard wiederherstellen' })
    ).not.toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('offers a reset once something was changed', async () => {
    const onReset = vi.fn();
    const { user } = renderWithProviders(
      <ProjectWidgetsPane visible={['cloud']} hidden={[]} onChange={vi.fn()} onReset={onReset} />
    );
    expect(screen.getByText('Alle Widgets stehen in der Seitenleiste.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Standard wiederherstellen' }));
    expect(onReset).toHaveBeenCalledOnce();
  });
});
