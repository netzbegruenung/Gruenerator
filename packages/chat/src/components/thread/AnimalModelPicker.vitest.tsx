import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import { ModelPreferencesProvider } from '../../context/ModelPreferencesContext';
import { useAgentStore } from '../../stores/chatStore';
import { axe } from '../../test-utils';

import { AnimalModelPicker } from './AnimalModelPicker';

afterEach(() => {
  act(() => useAgentStore.getState().setSelectedModel('auto'));
});

const trigger = () => screen.getByRole('button', { name: /^Modell wählen:/ });
const tiles = () =>
  screen
    .getAllByRole('button', { pressed: undefined })
    .filter((b) => b.hasAttribute('aria-pressed'));

describe('AnimalModelPicker', () => {
  it('shows the fox by default and opens four tiles that stay open on a pick', async () => {
    const user = userEvent.setup();
    render(<AnimalModelPicker />);
    expect(trigger()).toHaveTextContent('Ausgewogen');
    expect(trigger()).toHaveAttribute('aria-expanded', 'false');

    await user.click(trigger());
    expect(trigger()).toHaveAttribute('aria-expanded', 'true');
    expect(tiles().map((t) => t.textContent)).toEqual([
      'SupergrünSpart Strom',
      'AusgewogenPasst sich an',
      'SpeedAntwortet sofort',
      'UltraDenkt gründlich',
    ]);

    await user.click(screen.getByRole('button', { name: /^Speed/ }));
    expect(screen.getByRole('button', { name: /^Speed/ })).toHaveAttribute('aria-pressed', 'true');
    expect(useAgentStore.getState().selectedModel).toBe('gruenerator-speed');
    expect(trigger()).toHaveTextContent('Speed');
    expect(trigger()).toHaveAttribute('aria-expanded', 'true');

    await user.keyboard('{Escape}');
    expect(trigger()).toHaveAttribute('aria-expanded', 'false');
    expect(trigger()).toHaveFocus();
  });

  it('hides an animal whose lane is switched off', async () => {
    const user = userEvent.setup();
    render(
      <ModelPreferencesProvider
        enabledModelIds={new Set(['gruenerator-small', 'gruenerator-ultra'])}
      >
        <AnimalModelPicker />
      </ModelPreferencesProvider>
    );
    await user.click(trigger());
    expect(tiles().map((t) => t.textContent)).toEqual([
      'SupergrünSpart Strom',
      'AusgewogenPasst sich an',
      'UltraDenkt gründlich',
    ]);
  });

  it('offers Panda only to people who have it unlocked', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<AnimalModelPicker />);
    await user.click(trigger());
    expect(screen.queryByRole('button', { name: /^Panda/ })).toBeNull();
    unmount();

    render(
      <ModelPreferencesProvider
        enabledModelIds={
          new Set([
            'gruenerator-small',
            'gruenerator-medium',
            'gruenerator-speed',
            'gruenerator-ultra',
            'gruenerator-panda',
          ])
        }
      >
        <AnimalModelPicker />
      </ModelPreferencesProvider>
    );
    await user.click(trigger());
    expect(screen.getByRole('button', { name: /^Panda/ })).toBeInTheDocument();
    expect(tiles()).toHaveLength(5);
  });

  it('has no axe violations while open', async () => {
    const user = userEvent.setup();
    const { baseElement } = render(<AnimalModelPicker />);
    await user.click(trigger());
    // Die Testseite hat keine Landmarken; das prüft die App, nicht der Wähler.
    expect(await axe(baseElement, { rules: { region: { enabled: false } } })).toHaveNoViolations();
  });
});
