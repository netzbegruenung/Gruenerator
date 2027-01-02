import {
  DEFAULT_HIDDEN_SIDEBAR_CARDS,
  DEFAULT_MAIN_WIDGETS,
  type ProjectSidebarCard,
  setGroupViewPrefsBodySchema,
} from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import {
  availableWidgets,
  mobileWidgetGroups,
  placeWidget,
  placeWidgetInList,
  type ProjectWidgetLayout,
  PROJECT_SIDEBAR_CARD_LABELS,
  PROJECT_WIDGET_DESCRIPTIONS,
  removeWidget,
  RESET_WIDGET_PREFS,
  resolveWidgetLayout,
  type SavedWidgetPrefs,
  widgetLayoutPrefs,
} from './widgetLayout.js';

const team = {
  isSystem: false,
  hasTasks: true,
  hasChats: true,
  hasLinks: false,
  hasAustausch: false,
  hasRecurring: true,
  hasCalendar: false,
};
const available = availableWidgets(team);
/** Zeile eines Mitglieds, das nie etwas eingerichtet hat (Spaltenstandard). */
const untouched: SavedWidgetPrefs = {
  order: [],
  hidden: DEFAULT_HIDDEN_SIDEBAR_CARDS,
  main: DEFAULT_MAIN_WIDGETS,
};
const asSaved = (prefs: ReturnType<typeof widgetLayoutPrefs>): SavedWidgetPrefs => ({
  order: prefs.widgetOrder,
  hidden: prefs.hiddenSidebarCards,
  main: prefs.mainWidgets,
});

describe('availableWidgets', () => {
  it('keeps the system project to what is there', () => {
    expect(
      availableWidgets({
        ...team,
        isSystem: true,
        hasChats: false,
        hasAustausch: true,
      })
    ).toEqual(['workplace', 'aktivitaet', 'austausch', 'projektwissen']);
  });
});

describe('the widget „Kalender“', () => {
  const withCalendar = availableWidgets({ ...team, hasCalendar: true });

  it('exists only with a calendar and never in the system project', () => {
    expect(available).not.toContain('kalender');
    expect(withCalendar).toContain('kalender');
    expect(availableWidgets({ ...team, hasCalendar: true, isSystem: true })).not.toContain(
      'kalender'
    );
    expect(PROJECT_SIDEBAR_CARD_LABELS.kalender).toBe('Kalender');
    expect(PROJECT_WIDGET_DESCRIPTIONS.kalender).toBe('Die nächsten Termine im Projekt');
  });

  it('waits in the picker, with and without an own arrangement', () => {
    expect(resolveWidgetLayout(withCalendar, untouched).removed).toContain('kalender');
    const own = asSaved(
      widgetLayoutPrefs(removeWidget(resolveWidgetLayout(available, untouched), 'chats'), untouched)
    );
    expect(resolveWidgetLayout(withCalendar, own).removed).toContain('kalender');
  });

  it('shows its content on a phone and survives being saved', () => {
    const layout = placeWidget(resolveWidgetLayout(withCalendar, untouched), 'kalender', 'side', 1);
    expect(mobileWidgetGroups(layout)).toContainEqual(['kalender']);
    const prefs = widgetLayoutPrefs(layout, untouched);
    expect(setGroupViewPrefsBodySchema.parse(prefs).widgetOrder).toContain('kalender');
    expect(resolveWidgetLayout(withCalendar, asSaved(prefs)).side).toContain('kalender');
    // Where it is not offered, what was saved about it stays.
    expect(
      widgetLayoutPrefs(resolveWidgetLayout(available, asSaved(prefs)), asSaved(prefs)).widgetOrder
    ).toContain('kalender');
  });
});

describe('resolveWidgetLayout', () => {
  it('shows the built-in default; the rest waits in the picker', () => {
    expect(resolveWidgetLayout(available, untouched)).toEqual({
      main: ['workplace', 'aktivitaet'],
      side: ['projektwissen', 'aufgaben', 'chats'],
      removed: ['wiederkehrend', 'cloud'],
    });
  });

  it('adds Austausch and links where the project has them', () => {
    const layout = resolveWidgetLayout(
      availableWidgets({ ...team, hasLinks: true, hasAustausch: true }),
      untouched
    );
    expect(layout.main).toEqual(['workplace', 'aktivitaet', 'austausch']);
    expect(layout.side.at(-1)).toBe('links');
  });

  it('uses the project default until the person arranges the page', () => {
    const projectDefault = { main: ['chats', 'chats', 'zukunft'], side: ['workplace', 'chats'] };
    const layout = resolveWidgetLayout(available, untouched, projectDefault);
    expect(layout.main).toEqual(['chats']);
    expect(layout.side).toEqual(['projektwissen', 'workplace']);
    expect(layout.removed).toContain('aktivitaet');

    const own = asSaved(widgetLayoutPrefs(removeWidget(layout, 'chats'), untouched));
    expect(resolveWidgetLayout(available, own, projectDefault).main).toEqual([]);
  });

  it('shows Cloud once the server un-hid it, and respects a card hidden in the app', () => {
    const layout = resolveWidgetLayout(available, {
      ...untouched,
      hidden: ['aufgaben', 'chats', 'aktivitaet'],
    });
    expect(layout.side).toEqual(['projektwissen', 'aufgaben', 'chats', 'cloud']);
    expect(layout.removed).toContain('aktivitaet');
  });

  it('keeps a layout from before the widget page and adds the former tabs', () => {
    expect(
      resolveWidgetLayout(availableWidgets({ ...team, hasAustausch: true }), {
        order: ['aktivitaet', 'chats', 'gedaechtnis', 'cloud'],
        hidden: ['cloud'],
        main: ['chats'],
      })
    ).toEqual({
      main: ['workplace', 'chats', 'austausch'],
      // „gedaechtnis“ ist kein Widget mehr; eine gespeicherte Anordnung überlebt das.
      side: ['projektwissen', 'aktivitaet'],
      removed: ['aufgaben', 'wiederkehrend', 'cloud'],
    });
  });

  it('offers a new widget only in the picker of a customized page', () => {
    const own = asSaved(widgetLayoutPrefs(resolveWidgetLayout(available, untouched), untouched));
    const later = resolveWidgetLayout([...available, 'links'], own);
    expect(later.removed).toContain('links');
    expect(later.side).not.toContain('links');
  });
});

describe('widgetLayoutPrefs', () => {
  it('survives saving and loading; only the fixed widget comes back when all are removed', () => {
    let layout = resolveWidgetLayout(available, untouched);
    for (const card of available) layout = removeWidget(layout, card);
    const loaded = resolveWidgetLayout(available, asSaved(widgetLayoutPrefs(layout, untouched)));
    expect(loaded.main).toEqual([]);
    expect(loaded.side).toEqual(['projektwissen']);
    expect(new Set(loaded.removed)).toEqual(
      new Set(available.filter((card) => card !== 'projektwissen'))
    );
  });

  it('keeps the place of a widget the project lacks right now', () => {
    const withLinks = [...available, 'links' as const];
    const first = placeWidget(resolveWidgetLayout(withLinks, untouched), 'links', 'main', 9);
    const saved = asSaved(widgetLayoutPrefs(first, untouched));
    const without = resolveWidgetLayout(available, saved);
    const again = asSaved(widgetLayoutPrefs(removeWidget(without, 'chats'), saved));
    expect(resolveWidgetLayout(withLinks, again).main).toContain('links');
  });

  it('fits the server schema', () => {
    const prefs = widgetLayoutPrefs(resolveWidgetLayout(available, untouched), {
      order: ['zukunft'],
      hidden: ['zukunft'],
      main: [],
    });
    expect(setGroupViewPrefsBodySchema.parse(prefs)).toEqual(prefs);
    expect(setGroupViewPrefsBodySchema.parse(RESET_WIDGET_PREFS)).toEqual(RESET_WIDGET_PREFS);
  });
});

describe('placeWidget', () => {
  it('moves across columns, into an empty one and clamps the index', () => {
    const layout = {
      main: ['workplace' as const, 'aktivitaet' as const],
      side: [],
      removed: ['chats' as const],
    };
    expect(placeWidget(layout, 'workplace', 'side', 5)).toEqual({
      main: ['aktivitaet'],
      side: ['workplace'],
      removed: ['chats'],
    });
    expect(placeWidget(layout, 'chats', 'main', 1).main).toEqual([
      'workplace',
      'chats',
      'aktivitaet',
    ]);
  });
});

describe('placeWidgetInList', () => {
  it('moves in the one list of a phone and keeps the columns of the others', () => {
    const layout: ProjectWidgetLayout = {
      main: ['workplace', 'aktivitaet'],
      side: ['projektwissen', 'chats'],
      removed: ['cloud'],
    };
    const list = (card: ProjectSidebarCard, index: number) => {
      const { main, side } = placeWidgetInList(layout, card, index);
      return [main, side];
    };
    expect(list('chats', 0)).toEqual([['chats', 'workplace', 'aktivitaet'], ['projektwissen']]);
    expect(list('workplace', 3)).toEqual([['aktivitaet'], ['projektwissen', 'chats', 'workplace']]);
    // At the seam between the columns each one stays in its own.
    expect(list('chats', 2)).toEqual([
      ['workplace', 'aktivitaet'],
      ['chats', 'projektwissen'],
    ]);
    expect(list('workplace', 1)).toEqual([
      ['aktivitaet', 'workplace'],
      ['projektwissen', 'chats'],
    ]);
  });
});

describe('mobileWidgetGroups', () => {
  it('keeps the order, left column first, and joins consecutive rows into one list', () => {
    expect(
      mobileWidgetGroups({
        main: ['chats', 'workplace', 'austausch'],
        side: ['links', 'aktivitaet', 'aufgaben'],
      })
    ).toEqual([['chats'], ['workplace'], ['austausch', 'links'], ['aktivitaet'], ['aufgaben']]);
    expect(mobileWidgetGroups({ main: [], side: [] })).toEqual([]);
  });
});
