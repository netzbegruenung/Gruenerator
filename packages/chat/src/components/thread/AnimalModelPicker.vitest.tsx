import { type ReasoningPreference } from '@gruenerator/contracts';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ModelPreferencesProvider } from '../../context/ModelPreferencesContext';
import { useAgentStore } from '../../stores/chatStore';
import { axe } from '../../test-utils';

import { AnimalModelPicker } from './AnimalModelPicker';

const isMobile = vi.hoisted(() => ({ value: false }));
vi.mock('@gruenerator/ui', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useIsMobile: () => isMobile.value,
}));

afterEach(() => {
  act(() => useAgentStore.getState().setSelectedModel('auto'));
  isMobile.value = false;
  vi.restoreAllMocks();
});

const save = vi.fn();
type Reasoning = Partial<Record<string, ReasoningPreference>>;

/** Der Wähler mit einem Konto dahinter: was gespeichert wird, steht danach da. */
function WithAccount({ initial = {} }: { initial?: Reasoning }) {
  const [reasoning, setReasoning] = useState(initial);
  return (
    <ModelPreferencesProvider
      reasoningSettings={{
        reasoning,
        tierModels: {},
        save: (key, value) => {
          save(key, value);
          setReasoning((r) => ({ ...r, [key]: value }));
        },
      }}
    >
      <AnimalModelPicker />
    </ModelPreferencesProvider>
  );
}

const trigger = () => screen.getByRole('button', { name: /^Modell /, hidden: true });
const model = (name: string) => screen.getByRole('menuitemradio', { name });
const models = () =>
  within(screen.getByRole('group', { name: 'Modell' }))
    .getAllByRole('menuitemradio')
    .map((r) => r.textContent);
const reasoningRow = () => screen.getByRole('menuitem', { name: /^Nachdenken/ });
const levels = () => screen.queryByRole('group', { name: 'Nachdenken' });

describe('AnimalModelPicker', () => {
  it('starts on „Ausgewogen“ and stays open on a pick', async () => {
    const user = userEvent.setup();
    render(<AnimalModelPicker />);
    expect(trigger()).toHaveAccessibleName('Modell Ausgewogen');

    await user.click(trigger());
    expect(models()).toEqual(['Supergrün', 'Ausgewogen', 'Speed', 'Ultra']);
    expect(model('Ausgewogen')).toBeChecked();

    await user.click(model('Ultra'));
    expect(model('Ultra')).toBeChecked();
    expect(useAgentStore.getState().selectedModel).toBe('gruenerator-ultra');

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(trigger()).toHaveFocus();
  });

  it('offers no „Nachdenken“ until the account settings are loaded', async () => {
    const user = userEvent.setup();
    render(<AnimalModelPicker />);
    await user.click(trigger());
    expect(screen.queryByRole('menuitem', { name: /Nachdenken/ })).toBeNull();
  });

  it('hides an animal whose lane is switched off and shows Panda once unlocked', async () => {
    const user = userEvent.setup();
    render(
      <ModelPreferencesProvider
        enabledModelIds={new Set(['gruenerator-small', 'gruenerator-ultra', 'gruenerator-panda'])}
      >
        <AnimalModelPicker />
      </ModelPreferencesProvider>
    );
    await user.click(trigger());
    expect(models()).not.toContain('Speed');
    expect(models()).toContain('Panda');
  });

  it('saves a level by keyboard, keeps both menus open and names it on the button', async () => {
    const user = userEvent.setup();
    render(<WithAccount />);
    expect(trigger()).toHaveAccessibleName('Modell Ausgewogen Nachdenken Automatisch');
    expect(within(trigger()).getByText('Automatisch')).toHaveClass('sr-only');

    act(() => trigger().focus());
    await user.keyboard('{Enter}');
    expect(levels()).toBeNull();
    await user.keyboard('{End}');
    expect(reasoningRow()).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    await waitFor(() => expect(levels()).toBeInTheDocument());
    expect(model('Automatisch Empfohlen')).toBeChecked();

    await user.keyboard('{End}{Enter}');
    expect(save).toHaveBeenLastCalledWith('gruenerator-medium:gemma-balanced', 'on');
    expect(model('Gründlich')).toBeChecked();
    expect(trigger()).toHaveAccessibleName('Modell Ausgewogen Nachdenken Gründlich');
    expect(within(trigger()).getByText('Gründlich')).not.toHaveClass('sr-only');

    await user.keyboard('{ArrowLeft}');
    await waitFor(() => expect(levels()).toBeNull());
    expect(reasoningRow()).toHaveFocus();
  });

  it('shows „Aus“ on Speed and brings the earlier level back afterwards', async () => {
    const user = userEvent.setup();
    render(<WithAccount initial={{ 'gruenerator-medium:gemma-balanced': 'on' }} />);
    save.mockClear();
    await user.click(trigger());
    await user.click(reasoningRow());
    await waitFor(() => expect(levels()).toBeInTheDocument());

    await user.click(model('Speed'));
    expect(levels()).toBeNull();
    expect(reasoningRow()).toHaveTextContent('Aus');
    expect(reasoningRow()).toHaveAttribute('aria-disabled', 'true');
    expect(trigger()).toHaveAccessibleName('Modell Speed Nachdenken aus');

    await user.click(model('Ausgewogen'));
    expect(trigger()).toHaveAccessibleName('Modell Ausgewogen Nachdenken Gründlich');
    expect(levels()).toBeNull();
    expect(save).not.toHaveBeenCalled();
  });

  // Per Tastatur: ohne Maße schließt Radix das Untermenü, sobald die Maus hinüberfährt.
  it('offers „Maximal“ on Ultra but not on Ausgewogen', async () => {
    const user = userEvent.setup();
    render(<WithAccount />);
    await user.click(trigger());
    await user.click(reasoningRow());
    await waitFor(() => expect(levels()).toBeInTheDocument());
    expect(screen.queryByRole('menuitemradio', { name: 'Maximal' })).toBeNull();

    await user.click(model('Ultra'));
    act(() => reasoningRow().focus());
    await user.keyboard('{ArrowRight}');
    await waitFor(() => expect(model('Maximal')).toBeInTheDocument());
    await user.keyboard('{End}{Enter}');
    expect(save).toHaveBeenLastCalledWith('gruenerator-ultra:mistral-flash', 'max');
    expect(trigger()).toHaveAccessibleName('Modell Ultra Nachdenken Maximal');
  });

  it('has no axe violations with both menus open', async () => {
    const user = userEvent.setup();
    const { baseElement } = render(<WithAccount />);
    await user.click(trigger());
    await user.click(reasoningRow());
    await waitFor(() => expect(levels()).toBeInTheDocument());
    // Die Testseite hat keine Landmarken; das prüft die App, nicht der Wähler.
    expect(await axe(baseElement, { rules: { region: { enabled: false } } })).toHaveNoViolations();
  });

  // Review #6723: a tall draft pushes the composer down a short window.
  describe('in a short window', () => {
    const rect = (top: number, bottom: number) =>
      ({ top, bottom, left: 100, right: 700, width: 600, height: bottom - top }) as DOMRect;

    async function openIn(form: DOMRect) {
      vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(500);
      vi.spyOn(HTMLFormElement.prototype, 'getBoundingClientRect').mockReturnValue(form);
      const user = userEvent.setup();
      render(
        <form>
          <AnimalModelPicker />
        </form>
      );
      await user.click(trigger());
    }
    const animal = () => document.querySelector('.tierwahl-fenster');

    it('drops the animal before the menu would leave the top', async () => {
      // Four rows are 206 px: above 240 - 21 fits, with the animal (120) it does not.
      await openIn(rect(240, 480));
      expect(animal()).toBeNull();
      expect(screen.getByRole('menu').style.maxHeight).toBe('none');
    });

    it('lets the menu scroll when neither side fits it', async () => {
      await openIn(rect(90, 480));
      expect(animal()).toBeNull();
      // Above: 90 - 13 - 8 = 69 px, below: none.
      expect(screen.getByRole('menu').style.maxHeight).toBe('69px');
    });
  });

  describe('on a phone', () => {
    it('slides the levels in and back within the same sheet', async () => {
      isMobile.value = true;
      const user = userEvent.setup();
      const { baseElement } = render(<WithAccount />);
      await user.click(trigger());
      await user.click(screen.getByRole('button', { name: /^Nachdenken Automatisch/ }));
      expect(screen.getByRole('button', { name: 'Zurück von Nachdenken' })).toHaveFocus();

      await user.click(screen.getByRole('button', { name: 'Kurz' }));
      expect(save).toHaveBeenLastCalledWith('gruenerator-medium:gemma-balanced', 'off');
      expect(
        await axe(baseElement, { rules: { region: { enabled: false } } })
      ).toHaveNoViolations();

      await user.click(screen.getByRole('button', { name: 'Zurück von Nachdenken' }));
      expect(screen.getByRole('button', { name: /^Nachdenken Kurz/ })).toHaveFocus();
      await user.click(screen.getByRole('button', { name: 'Speed' }));
      expect(screen.getByRole('button', { name: /^Nachdenken Aus/ })).toBeDisabled();
    });
  });
});
