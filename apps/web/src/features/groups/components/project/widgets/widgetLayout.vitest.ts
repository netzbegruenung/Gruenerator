import { describe, expect, it } from 'vitest';

import {
  availableWidgets,
  isWidgetLayoutCustomized,
  orderWidgets,
  widgetLayoutPrefs,
} from './widgetLayout';

const team = {
  isSystem: false,
  isTeam: true,
  canShare: true,
  hasRecipes: false,
  hasNotebooks: false,
  hasLinks: false,
};

describe('availableWidgets', () => {
  it('offers every widget but links in a project', () => {
    expect(availableWidgets(team)).toEqual([
      'anweisungen',
      'gedaechtnis',
      'wiederkehrend',
      'rezepte',
      'notebooks',
      'aufgaben',
      'inhalte',
      'cloud',
      'mitglieder',
    ]);
  });

  it('keeps the system project to what is there', () => {
    expect(
      availableWidgets({
        ...team,
        isSystem: true,
        isTeam: false,
        canShare: false,
        hasNotebooks: true,
      })
    ).toEqual(['notebooks', 'inhalte']);
  });
});

describe('orderWidgets', () => {
  it('puts the saved order first, drops unknown ids, appends new ones', () => {
    expect(orderWidgets(['a', 'b', 'c', 'd'], ['c', 'x', 'a', 'c'])).toEqual(['c', 'a', 'b', 'd']);
    expect(orderWidgets(['a', 'b'], [])).toEqual(['a', 'b']);
  });
});

describe('isWidgetLayoutCustomized', () => {
  it('is false for the default and true once order or selection differ', () => {
    expect(isWidgetLayoutCustomized([], ['mitglieder'])).toBe(false);
    expect(isWidgetLayoutCustomized(['inhalte'], ['mitglieder'])).toBe(true);
    expect(isWidgetLayoutCustomized([], ['cloud'])).toBe(true);
    expect(isWidgetLayoutCustomized([], [])).toBe(true);
  });
});

describe('widgetLayoutPrefs', () => {
  it('saves order and selection and keeps hidden widgets the project lacks', () => {
    expect(
      widgetLayoutPrefs(
        { visible: ['inhalte'], hidden: ['cloud'] },
        ['links', 'cloud'],
        ['inhalte', 'cloud']
      )
    ).toEqual({ widgetOrder: ['inhalte', 'cloud'], hiddenSidebarCards: ['cloud', 'links'] });
  });
});
