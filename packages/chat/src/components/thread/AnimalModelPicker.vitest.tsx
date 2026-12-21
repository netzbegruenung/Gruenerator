import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ModelPreferencesProvider } from '../../context/ModelPreferencesContext';
import { useAgentStore } from '../../stores/chatStore';
import { axe } from '../../test-utils';

import { AnimalModelPicker } from './AnimalModelPicker';

afterEach(() => {
  act(() => useAgentStore.getState().setSelectedModel('auto'));
  vi.restoreAllMocks();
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
      'Supergrün',
      'Ausgewogen',
      'Speed',
      'Ultra',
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
    expect(tiles().map((t) => t.textContent)).toEqual(['Supergrün', 'Ausgewogen', 'Ultra']);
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

  // Review #6723: a tall draft pushes the composer down a short window.
  describe('in a short window', () => {
    const rect = (top: number, bottom: number) =>
      ({ top, bottom, left: 100, right: 700, width: 600, height: bottom - top }) as DOMRect;

    function layoutWith(form: DOMRect, menuHeight: number) {
      vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(400);
      vi.spyOn(HTMLFormElement.prototype, 'getBoundingClientRect').mockReturnValue(form);
      vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (
        this: HTMLElement
      ) {
        return this.classList.contains('tierwahl-menue') ? menuHeight : 0;
      });
    }
    const menu = () => screen.getByRole('group', { name: 'Modell' });
    const animal = () => document.querySelector('.tierwahl-fenster');

    it('drops the animal before the menu would leave the top', async () => {
      layoutWith(rect(200, 380), 120);
      const user = userEvent.setup();
      render(
        <form>
          <AnimalModelPicker />
        </form>
      );
      await user.click(trigger());
      expect(animal()).toBeNull();
      // Right above the composer: 400 - (200 - 12).
      expect(menu().style.bottom).toBe('212px');
      expect(menu().style.maxHeight).toBe('');
    });

    it('lets the menu scroll when neither side fits it', async () => {
      layoutWith(rect(90, 380), 120);
      const user = userEvent.setup();
      render(
        <form>
          <AnimalModelPicker />
        </form>
      );
      await user.click(trigger());
      expect(animal()).toBeNull();
      // Above: 90 - 12 - 8 = 70 px, below: none.
      expect(menu().style.maxHeight).toBe('70px');
      expect(menu().style.overflowY).toBe('auto');
    });
  });
});
