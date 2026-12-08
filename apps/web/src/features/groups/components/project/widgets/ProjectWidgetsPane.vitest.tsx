import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { axe, renderWithProviders } from '../../../../../test-utils';

import { ProjectWidgetsPane } from './ProjectWidgetsPane';

describe('ProjectWidgetsPane', () => {
  it('switches widgets on and off and reorders them without dragging', async () => {
    const onChange = vi.fn();
    const { user, container } = renderWithProviders(
      <ProjectWidgetsPane
        order={['gedaechtnis', 'cloud', 'mitglieder']}
        hidden={['gedaechtnis']}
        onChange={onChange}
        onReset={null}
      />
    );
    // Hidden AI widgets keep working, and the list says so.
    expect(screen.getByText(/wirken in Chats weiter/)).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Gedächtnis' })).not.toBeChecked();

    await user.click(screen.getByRole('switch', { name: 'Gedächtnis' }));
    expect(onChange).toHaveBeenLastCalledWith({
      order: ['gedaechtnis', 'cloud', 'mitglieder'],
      hidden: [],
    });

    await user.click(screen.getByRole('switch', { name: 'Cloud' }));
    expect(onChange).toHaveBeenLastCalledWith({
      order: ['gedaechtnis', 'cloud', 'mitglieder'],
      hidden: ['gedaechtnis', 'cloud'],
    });

    await user.click(screen.getByRole('button', { name: 'Mitglieder nach oben' }));
    expect(onChange).toHaveBeenLastCalledWith({
      order: ['gedaechtnis', 'mitglieder', 'cloud'],
      hidden: ['gedaechtnis'],
    });
    expect(screen.getByRole('button', { name: 'Gedächtnis nach oben' })).toBeDisabled();

    expect(
      screen.queryByRole('button', { name: 'Standard wiederherstellen' })
    ).not.toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('offers a reset once something was changed', async () => {
    const onReset = vi.fn();
    const { user } = renderWithProviders(
      <ProjectWidgetsPane order={['cloud']} hidden={[]} onChange={vi.fn()} onReset={onReset} />
    );
    await user.click(screen.getByRole('button', { name: 'Standard wiederherstellen' }));
    expect(onReset).toHaveBeenCalledOnce();
  });
});
