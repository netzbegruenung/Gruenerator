import { type ProjectSidebarCard } from '@gruenerator/contracts';
import { type ProjectWidgetLayout } from '@gruenerator/shared/groups';
import { WidgetCard, WidgetPlacementContext } from '@gruenerator/ui';
import { screen, within } from '@testing-library/react';
import { useContext, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { axe, renderWithProviders } from '../../../../../test-utils';

import { WidgetBoard } from './WidgetBoard';

const START: ProjectWidgetLayout = {
  main: ['workplace', 'aktivitaet'],
  side: ['mitglieder', 'chats'],
  removed: ['cloud'],
};

function Widget({ card }: { card: ProjectSidebarCard }) {
  return (
    <WidgetCard title={`Karte ${card}`}>
      <p>{useContext(WidgetPlacementContext)}</p>
      <button type="button">Aktion {card}</button>
    </WidgetCard>
  );
}

function setup(over: Partial<React.ComponentProps<typeof WidgetBoard>> = {}, start = START) {
  const onChange = vi.fn<(layout: ProjectWidgetLayout) => void>();
  function Host() {
    const [layout, setLayout] = useState(start);
    return (
      <WidgetBoard
        layout={layout}
        render={(card) => <Widget card={card} />}
        onChange={(next) => {
          onChange(next);
          setLayout(next);
        }}
        onReset={null}
        onSaveAsDefault={null}
        {...over}
      />
    );
  }
  return { onChange, ...renderWithProviders(<Host />) };
}

const column = (name: string) => within(screen.getByRole('region', { name }));

describe('WidgetBoard', () => {
  it('shows both columns, and the controls only while customizing', async () => {
    const { user, container } = setup();
    expect(column('Linke Spalte').getByText('Karte workplace')).toBeInTheDocument();
    expect(column('Rechte Spalte').getAllByText('side')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Chats entfernen' })).not.toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();

    await user.click(screen.getByRole('button', { name: 'Widgets anpassen' }));
    expect(screen.getByText('Zum Verschieben ziehen')).toBeInTheDocument();
    // Ohne etwas darin gibt es kein Menü.
    expect(screen.queryByRole('button', { name: 'Weitere Optionen' })).not.toBeInTheDocument();
    // Was in den Karten steht, ist so lange nicht bedienbar.
    expect(screen.getByText('Aktion chats').closest('[inert]')).not.toBeNull();
    expect(await axe(container)).toHaveNoViolations();

    await user.click(screen.getByRole('button', { name: 'Fertig' }));
    expect(screen.getByRole('button', { name: 'Widgets anpassen' })).toHaveFocus();
    expect(screen.getByText('Aktion chats').closest('[inert]')).toBeNull();
  });

  it('moves with the arrow button and the arrow keys, and focus follows the widget', async () => {
    const { user, onChange } = setup();
    await user.click(screen.getByRole('button', { name: 'Widgets anpassen' }));
    await user.click(screen.getByRole('button', { name: 'Aktivität nach rechts verschieben' }));
    expect(onChange).toHaveBeenLastCalledWith({
      main: ['workplace'],
      side: ['mitglieder', 'aktivitaet', 'chats'],
      removed: ['cloud'],
    });
    expect(screen.getByRole('button', { name: 'Aktivität nach links verschieben' })).toHaveFocus();

    await user.keyboard('{ArrowUp}');
    expect(onChange.mock.lastCall?.[0].side).toEqual(['aktivitaet', 'mitglieder', 'chats']);
    // Am Rand passiert nichts, auch kein Speichern.
    const calls = onChange.mock.calls.length;
    await user.keyboard('{ArrowUp}');
    expect(onChange).toHaveBeenCalledTimes(calls);

    await user.keyboard('{ArrowLeft}');
    expect(onChange.mock.lastCall?.[0].main).toEqual(['aktivitaet', 'workplace']);
    expect(screen.getByRole('button', { name: 'Aktivität nach rechts verschieben' })).toHaveFocus();
  });

  it('removes a widget and adds it back to the column the dialog was opened from', async () => {
    const { user, onChange } = setup();
    await user.click(screen.getByRole('button', { name: 'Widgets anpassen' }));
    await user.click(screen.getByRole('button', { name: 'Chats entfernen' }));
    expect(onChange).toHaveBeenLastCalledWith({
      ...START,
      side: ['mitglieder'],
      removed: ['cloud', 'chats'],
    });
    await user.click(screen.getByRole('button', { name: 'Widget hinzufügen, Linke Spalte' }));
    const dialog = await screen.findByRole('dialog', { name: 'Widget hinzufügen' });
    expect(within(dialog).queryByText('Workplace')).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Chats hinzufügen' }));
    expect(onChange).toHaveBeenLastCalledWith({
      main: ['workplace', 'aktivitaet', 'chats'],
      side: ['mitglieder'],
      removed: ['cloud'],
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('lets the fixed widget move but not go', async () => {
    const { user } = setup({}, { ...START, side: ['projektwissen', 'chats'] });
    await user.click(screen.getByRole('button', { name: 'Widgets anpassen' }));
    const name = 'Anweisungen, Kontext, Rezepte';
    expect(screen.queryByRole('button', { name: `${name} entfernen` })).toBeNull();
    expect(
      screen.getByRole('button', { name: `${name} nach links verschieben` })
    ).toBeInTheDocument();
  });

  it('says when every widget is already on the page', async () => {
    const { user } = setup({}, { ...START, removed: [] });
    await user.click(screen.getByRole('button', { name: 'Widgets anpassen' }));
    await user.click(screen.getByRole('button', { name: 'Widget hinzufügen, Rechte Spalte' }));
    expect(await screen.findByText('Alle Widgets sind schon auf der Seite.')).toBeVisible();
  });

  it('offers reset and project default only where they apply', async () => {
    const onReset = vi.fn();
    const onSaveAsDefault = vi.fn();
    const { user } = setup({ onReset, onSaveAsDefault });
    await user.click(screen.getByRole('button', { name: 'Widgets anpassen' }));
    await user.click(screen.getByRole('button', { name: 'Weitere Optionen' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Standard wiederherstellen' }));
    expect(onReset).toHaveBeenCalledOnce();
    await user.click(screen.getByRole('button', { name: 'Weitere Optionen' }));
    await user.click(
      await screen.findByRole('menuitem', { name: 'Als Standard fürs Projekt speichern' })
    );
    expect(onSaveAsDefault).toHaveBeenCalledWith(START);
  });

  it('is not customizable without a membership to save to', () => {
    setup({ onChange: null });
    expect(screen.queryByRole('button', { name: 'Widgets anpassen' })).not.toBeInTheDocument();
  });
});
