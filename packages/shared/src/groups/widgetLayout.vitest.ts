import { describe, expect, it } from 'vitest';

import {
  availableWidgets,
  isWidgetLayoutCustomized,
  orderWidgets,
  splitWidgetLayout,
  widgetLayoutPrefs,
} from './widgetLayout.js';

const team = {
  isSystem: false,
  isTeam: true,
  hasChats: true,
  hasLinks: false,
};

describe('availableWidgets', () => {
  it('offers every widget but links in a project', () => {
    // Anweisungen, Kontext und Rezepte stehen fest im Widget „Projekt".
    expect(availableWidgets(team)).toEqual([
      'aktivitaet',
      'gedaechtnis',
      'wiederkehrend',
      'aufgaben',
      'cloud',
      'mitglieder',
      'chats',
    ]);
  });

  it('keeps the system project to what is there', () => {
    expect(
      availableWidgets({
        ...team,
        isSystem: true,
        isTeam: false,
        hasChats: false,
      })
    ).toEqual(['aktivitaet']);
  });
});

describe('orderWidgets', () => {
  it('puts the saved order first, drops unknown ids, appends new ones', () => {
    expect(orderWidgets(['a', 'b', 'c', 'd'], ['c', 'x', 'a', 'c'])).toEqual(['c', 'a', 'b', 'd']);
    expect(orderWidgets(['a', 'b'], [])).toEqual(['a', 'b']);
  });
});

describe('isWidgetLayoutCustomized', () => {
  const hidden = ['mitglieder', 'cloud', 'aufgaben', 'chats'];
  it('is false for the default and true once order, selection or columns differ', () => {
    expect(isWidgetLayoutCustomized([], hidden, ['aktivitaet'])).toBe(false);
    expect(isWidgetLayoutCustomized([], [...hidden].reverse(), ['aktivitaet'])).toBe(false);
    expect(isWidgetLayoutCustomized(['cloud'], hidden, ['aktivitaet'])).toBe(true);
    expect(isWidgetLayoutCustomized([], ['mitglieder'], ['aktivitaet'])).toBe(true);
    expect(isWidgetLayoutCustomized([], hidden, ['aktivitaet', 'chats'])).toBe(true);
  });
});

describe('splitWidgetLayout', () => {
  it('puts the main widgets left in their saved order and the rest in the sidebar', () => {
    expect(
      splitWidgetLayout(['aktivitaet', 'gedaechtnis', 'cloud', 'chats'], {
        order: ['chats', 'aktivitaet'],
        hidden: ['cloud'],
        main: ['aktivitaet', 'chats'],
      })
    ).toEqual({
      main: ['chats', 'aktivitaet'],
      side: ['gedaechtnis', 'cloud'],
      hidden: ['cloud'],
    });
  });
});

describe('widgetLayoutPrefs', () => {
  it('saves columns, order and selection and keeps hidden widgets the project lacks', () => {
    expect(
      widgetLayoutPrefs(
        { main: ['aktivitaet'], side: ['cloud', 'gedaechtnis'], hidden: ['cloud'] },
        ['links', 'cloud'],
        ['aktivitaet', 'gedaechtnis', 'cloud']
      )
    ).toEqual({
      widgetOrder: ['aktivitaet', 'cloud', 'gedaechtnis'],
      mainWidgets: ['aktivitaet'],
      hiddenSidebarCards: ['cloud', 'links'],
    });
  });
});
