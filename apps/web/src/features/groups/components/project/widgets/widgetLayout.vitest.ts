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
  hasLinks: false,
};

describe('availableWidgets', () => {
  it('offers every widget but links in a project', () => {
    // Anweisungen, Kontext und Rezepte stehen fest im Widget „Projekt".
    expect(availableWidgets(team)).toEqual([
      'gedaechtnis',
      'wiederkehrend',
      'aufgaben',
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
      })
    ).toEqual([]);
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
    expect(isWidgetLayoutCustomized([], ['mitglieder', 'cloud', 'aufgaben'])).toBe(false);
    expect(isWidgetLayoutCustomized([], ['aufgaben', 'mitglieder', 'cloud'])).toBe(false);
    expect(isWidgetLayoutCustomized(['inhalte'], ['mitglieder', 'cloud', 'aufgaben'])).toBe(true);
    expect(isWidgetLayoutCustomized([], ['mitglieder'])).toBe(true);
    expect(isWidgetLayoutCustomized([], [])).toBe(true);
  });
});

describe('widgetLayoutPrefs', () => {
  it('saves order and selection and keeps hidden widgets the project lacks', () => {
    expect(
      widgetLayoutPrefs(
        { order: ['cloud', 'gedaechtnis'], hidden: ['cloud'] },
        ['links', 'cloud'],
        ['gedaechtnis', 'cloud']
      )
    ).toEqual({ widgetOrder: ['cloud', 'gedaechtnis'], hiddenSidebarCards: ['cloud', 'links'] });
  });
});
