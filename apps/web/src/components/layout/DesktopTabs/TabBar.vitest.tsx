import { useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';

import { useDesktopTabsStore } from '../../../stores/desktopTabsStore';
import { axe, renderWithProviders, screen } from '../../../test-utils';

import TabBar from './TabBar';

const titles = () => useDesktopTabsStore.getState().tabs.map((t) => t.title);

function Where() {
  return <output aria-label="Adresse">{useLocation().pathname}</output>;
}

function renderBar() {
  return renderWithProviders(
    <>
      <TabBar />
      <Where />
    </>
  );
}

beforeEach(() => {
  const { reset, visit, setTabTitle } = useDesktopTabsStore.getState();
  reset();
  visit('/projekte', '', false);
  visit('/office/a', '', false);
  setTabTitle('/office/a', 'Rede');
  visit('/boards/b', '', false);
  setTabTitle('/boards/b', 'Plan');
});

describe('TabBar', () => {
  it('zeigt den festen Start-Tab vor den Inhalten', async () => {
    const { container } = renderBar();
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Start', 'Rede', 'Plan']);
    // Start hat kein ×.
    expect(screen.getAllByTitle('Schließen')).toHaveLength(2);
    expect(await axe(container)).toHaveNoViolations();
  });

  it('wechselt zu Start, wo man zuletzt war, und zurück in einen Inhalt', async () => {
    const { user } = renderBar();
    await user.click(screen.getByRole('tab', { name: 'Start' }));
    expect(screen.getByLabelText('Adresse')).toHaveTextContent('/projekte');
    await user.click(screen.getByRole('tab', { name: /Rede/ }));
    expect(screen.getByLabelText('Adresse')).toHaveTextContent('/office/a');
  });

  it('schließt mit Entf und mit dem × und öffnet den zuletzt benutzten Tab', async () => {
    const { user } = renderBar();
    screen.getByRole('tab', { name: 'Plan' }).focus();
    await user.keyboard('{Delete}');
    expect(titles()).toEqual(['Rede']);
    expect(screen.getByLabelText('Adresse')).toHaveTextContent('/office/a');
    await user.click(screen.getByTitle('Schließen'));
    expect(titles()).toEqual([]);
    expect(screen.getByLabelText('Adresse')).toHaveTextContent('/projekte');
  });

  it('erreicht jeden Tab mit den Pfeiltasten, Pos1 und Ende', async () => {
    const { user } = renderBar();
    const start = screen.getByRole('tab', { name: 'Start' });
    start.focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: /Rede/ })).toHaveFocus();
    await user.keyboard('{End}');
    expect(screen.getByRole('tab', { name: /Plan/ })).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(start).toHaveFocus();
    await user.keyboard('{ArrowLeft}');
    expect(screen.getByRole('tab', { name: /Plan/ })).toHaveFocus();
    await user.keyboard('{Home}');
    expect(start).toHaveFocus();
  });

  it('verschiebt den fokussierten Tab mit Strg+Umschalt+Pfeil, nie vor Start', async () => {
    const { user } = renderBar();
    screen.getByRole('tab', { name: /Plan/ }).focus();
    await user.keyboard('{Control>}{Shift>}{ArrowLeft}{/Shift}{/Control}');
    expect(titles()).toEqual(['Plan', 'Rede']);
    expect(screen.getByRole('tab', { name: /Plan/ })).toHaveFocus();
    await user.keyboard('{Control>}{Shift>}{ArrowLeft}{/Shift}{/Control}');
    expect(titles()).toEqual(['Plan', 'Rede']);
  });

  // WCAG 2.5.7: die Reihenfolge lässt sich ohne Ziehen ändern.
  it('verschiebt einen Tab über sein Kontextmenü', async () => {
    const { user } = renderBar();
    await user.pointer({ keys: '[MouseRight]', target: screen.getByRole('tab', { name: /Rede/ }) });
    expect(screen.getByRole('menuitem', { name: 'Nach links verschieben' })).toHaveAttribute(
      'data-disabled'
    );
    await user.click(screen.getByRole('menuitem', { name: 'Nach rechts verschieben' }));
    expect(titles()).toEqual(['Plan', 'Rede']);
  });
});
