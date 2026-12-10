import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { axe, renderWithProviders } from '../../../../../test-utils';

import { ProjectWidgetsPane } from './ProjectWidgetsPane';

describe('ProjectWidgetsPane', () => {
  it('switches widgets on and off, reorders them and moves them between columns', async () => {
    const onChange = vi.fn();
    const { user, container } = renderWithProviders(
      <ProjectWidgetsPane
        main={['aktivitaet']}
        side={['gedaechtnis', 'cloud', 'mitglieder']}
        hidden={['gedaechtnis']}
        onChange={onChange}
        onReset={null}
      />
    );
    const mainList = screen.getByRole('region', { name: 'Hauptbereich' });
    expect(within(mainList).getByText('Aktivität')).toBeInTheDocument();
    // Hidden AI widgets keep working, and the list says so.
    expect(screen.getByText(/in Chats weiter/)).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Gedächtnis' })).not.toBeChecked();

    await user.click(screen.getByRole('switch', { name: 'Gedächtnis' }));
    expect(onChange).toHaveBeenLastCalledWith({
      main: ['aktivitaet'],
      side: ['gedaechtnis', 'cloud', 'mitglieder'],
      hidden: [],
    });

    await user.click(screen.getByRole('button', { name: 'Mitglieder nach oben' }));
    expect(onChange).toHaveBeenLastCalledWith({
      main: ['aktivitaet'],
      side: ['gedaechtnis', 'mitglieder', 'cloud'],
      hidden: ['gedaechtnis'],
    });

    await user.click(screen.getByRole('button', { name: 'Cloud in den Hauptbereich' }));
    expect(onChange).toHaveBeenLastCalledWith({
      main: ['aktivitaet', 'cloud'],
      side: ['gedaechtnis', 'mitglieder'],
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
      <ProjectWidgetsPane
        main={[]}
        side={['cloud']}
        hidden={[]}
        onChange={vi.fn()}
        onReset={onReset}
      />
    );
    await user.click(screen.getByRole('button', { name: 'Standard wiederherstellen' }));
    expect(onReset).toHaveBeenCalledOnce();
  });
});
