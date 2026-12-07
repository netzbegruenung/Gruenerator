import { beforeEach, describe, expect, it } from 'vitest';

import { useDesktopTabsStore, type Tab } from '../../../stores/desktopTabsStore';
import { renderWithProviders, screen } from '../../../test-utils';

import TabBar from './TabBar';

function tab(id: string, title: string): Tab {
  return { id, title, route: `/${id}`, isDirty: false, isLoading: false, createdAt: 0 };
}

function titles() {
  return useDesktopTabsStore.getState().tabs.map((t) => t.title);
}

beforeEach(() => {
  useDesktopTabsStore.setState({
    tabs: [tab('a', 'Start'), tab('b', 'Chat'), tab('c', 'Notebooks')],
    activeTabId: 'a',
    draggedTabId: null,
  });
});

describe('TabBar (Tastatur und Alternative zum Ziehen)', () => {
  it('erreicht jeden Tab mit den Pfeiltasten, Pos1 und Ende', async () => {
    const { user } = renderWithProviders(<TabBar />);
    const start = await screen.findByRole('tab', { name: /Start/ });
    start.focus();

    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: /Chat/ })).toHaveFocus();
    await user.keyboard('{End}');
    expect(screen.getByRole('tab', { name: /Notebooks/ })).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(start).toHaveFocus();
    await user.keyboard('{ArrowLeft}');
    expect(screen.getByRole('tab', { name: /Notebooks/ })).toHaveFocus();
    await user.keyboard('{Home}');
    expect(start).toHaveFocus();
  });

  it('verschiebt den fokussierten Tab mit Strg+Umschalt+Pfeil', async () => {
    const { user } = renderWithProviders(<TabBar />);
    const chat = await screen.findByRole('tab', { name: /Chat/ });
    chat.focus();

    await user.keyboard('{Control>}{Shift>}{ArrowRight}{/Shift}{/Control}');
    expect(titles()).toEqual(['Start', 'Notebooks', 'Chat']);
    expect(screen.getByRole('tab', { name: /Chat/ })).toHaveFocus();

    await user.keyboard('{Control>}{Shift>}{ArrowLeft}{ArrowLeft}{/Shift}{/Control}');
    expect(titles()).toEqual(['Chat', 'Start', 'Notebooks']);
  });

  // WCAG 2.5.7: die Reihenfolge lässt sich ohne Ziehen ändern.
  it('verschiebt einen Tab über sein Kontextmenü', async () => {
    const { user } = renderWithProviders(<TabBar />);
    const start = await screen.findByRole('tab', { name: /Start/ });

    await user.pointer({ keys: '[MouseRight]', target: start });
    expect(screen.queryByRole('menuitem', { name: 'Nach links verschieben' })).toHaveAttribute(
      'data-disabled'
    );
    await user.click(screen.getByRole('menuitem', { name: 'Nach rechts verschieben' }));

    expect(titles()).toEqual(['Chat', 'Start', 'Notebooks']);
  });

  it('schließt einen Tab über seinen Schließen-Knopf mit Enter', async () => {
    const { user } = renderWithProviders(<TabBar />);
    const close = await screen.findByRole('button', { name: 'Tab "Start" schließen' });
    close.focus();

    await user.keyboard('{Enter}');

    expect(titles()).toEqual(['Chat', 'Notebooks']);
  });
});
