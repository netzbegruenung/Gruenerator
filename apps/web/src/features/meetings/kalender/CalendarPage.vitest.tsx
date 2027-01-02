import { SCHEDULE_POLL_COPY } from '@gruenerator/contracts';
import { type CalendarEntry, type CalendarView } from '@gruenerator/contracts';
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { Announcer } from '@gruenerator/ui';
import { act, fireEvent, waitFor, within } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { useLocation } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAuthStore } from '../../../stores/authStore';
import { server } from '../../../test/msw-server';
import { axe, renderWithProviders, screen } from '../../../test-utils';

import CalendarPage from './CalendarPage';
import { useCalendarStore } from './calendarStore';
import { calendarGet, projectsAre, ownCalendarsAre, signInAsAdmin } from './testProjects';

vi.mock('../../../components/common/LoginRequired/withAuthRequired', () => ({
  default: (Component: unknown) => Component,
}));

// jsdom lays nothing out, and FullCalendar takes its ResizeObserver when it is imported. This one
// stays silent like the one of the setup, unless a test gives the elements a size.
const layout = vi.hoisted(() => {
  const state = { isMeasured: false };
  globalThis.ResizeObserver = class {
    constructor(private readonly callback: ResizeObserverCallback) {}
    observe(target: Element) {
      if (!state.isMeasured) return;
      queueMicrotask(() => this.callback([{ target } as ResizeObserverEntry], this));
    }
    unobserve() {}
    disconnect() {}
  };
  return state;
});

const API = 'http://localhost/api/calendar';
const ROUTE = '/meetings/kalender/mein?ansicht=liste&datum=2027-01-12';

const entry = (
  over: Partial<CalendarEntry> & Pick<CalendarEntry, 'source' | 'title'>
): CalendarEntry => ({
  id: `${over.source}:${over.title}`,
  allDay: false,
  start: '2027-01-12T17:00:00.000Z',
  end: '2027-01-12T18:00:00.000Z',
  path: null,
  calendarId: null,
  editable: false,
  ...over,
});

const ENTRIES: CalendarEntry[] = [
  entry({ source: 'recording', title: 'Vorstandssitzung', path: '/meetings/vorstand-abc123' }),
  entry({ source: 'poll', title: 'Klausur', path: '/termine/token' }),
  entry({
    source: 'card',
    title: 'Pressemitteilung',
    allDay: true,
    start: '2027-01-13',
    end: '2027-01-14',
    path: '/boards/redaktion',
  }),
  entry({
    source: 'google-calendar',
    title: 'Fraktion',
    start: '2027-01-14T08:00:00.000Z',
    end: '2027-01-14T09:30:00.000Z',
  }),
];

const view = (over: Partial<CalendarView> = {}): CalendarView => ({
  entries: ENTRIES,
  unavailable: [],
  connected: ['google-calendar'],
  subscriptions: [],
  ...over,
});

const respond = (body: CalendarView) => server.use(calendarGet(API, () => HttpResponse.json(body)));

function Location() {
  const { pathname, search } = useLocation();
  return <output data-testid="location">{pathname + search}</output>;
}

const location = () => screen.getByTestId('location').textContent;

async function mount(route = ROUTE) {
  const rendered = renderWithProviders(
    <>
      <Location />
      <CalendarPage />
    </>,
    { route }
  );
  await act(async () => {});
  return rendered;
}

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});

beforeEach(() => {
  signInAsAdmin();
  server.use(ownCalendarsAre());
  useCalendarStore.setState({ hidden: [], projects: [] });
  localStorage.clear();
  useAuthStore.setState({ locale: 'de-DE' });
  window.innerWidth = 1280;
  server.use(projectsAre());
});

describe('CalendarPage', () => {
  it('shows every entry and links those the app can open', async () => {
    const asked: string[] = [];
    server.use(
      calendarGet(API, ({ request }) => {
        asked.push(new URL(request.url).search);
        return HttpResponse.json(view());
      })
    );
    const { user } = await mount();

    expect(await screen.findByRole('link', { name: /Vorstandssitzung/ })).toHaveAttribute(
      'href',
      '/meetings/vorstand-abc123'
    );
    expect(screen.getByRole('link', { name: /Klausur/ })).toHaveAttribute('href', '/termine/token');
    expect(screen.getByRole('link', { name: /Pressemitteilung/ })).toHaveAttribute(
      'href',
      '/boards/redaktion'
    );
    expect(screen.getByText('Fraktion')).toBeVisible();
    expect(screen.queryByRole('link', { name: /Fraktion/ })).not.toBeInTheDocument();
    // The source is named, not only coloured.
    expect(screen.getByRole('link', { name: /Aufnahme:\s*Vorstandssitzung/ })).toBeVisible();
    expect(asked).toEqual(['?from=2027-01-11&to=2027-01-18']);

    // With a modifier key the browser opens the link itself.
    let isLeftToBrowser = false;
    const stop = (event: Event) => {
      isLeftToBrowser = !event.defaultPrevented;
      // jsdom cannot follow it.
      event.preventDefault();
    };
    window.addEventListener('click', stop, { once: true });
    fireEvent.click(screen.getByRole('link', { name: /Vorstandssitzung/ }), { ctrlKey: true });
    expect(isLeftToBrowser).toBe(true);
    expect(location()).toContain('/meetings/kalender/mein');

    await user.click(screen.getByRole('link', { name: /Vorstandssitzung/ }));
    expect(location()).toBe('/meetings/vorstand-abc123');
  });

  it('keeps a cut title reachable and leads back to the list', async () => {
    respond(view());
    const { user } = await mount();

    expect(await screen.findByTitle('Fraktion')).toHaveTextContent('Google Kalender: Fraktion');
    expect(screen.getByRole('heading', { name: 'Mein Kalender' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Zurück zur Kalender-Liste' }));
    expect(location()).toBe('/meetings/kalender');
  });

  it('leads to a new poll', async () => {
    respond(view());
    const { user } = await mount();

    await user.click(screen.getByRole('button', { name: 'Neu' }));
    await user.click(await screen.findByRole('menuitem', { name: SCHEDULE_POLL_COPY.name }));
    expect(location()).toBe('/meetings/termine/neu');
  });

  it('opens a dialog for an external entry', async () => {
    respond(view());
    const { user } = await mount();

    await user.click(await screen.findByText('Fraktion'));

    const dialog = await screen.findByRole('dialog', { name: 'Fraktion' });
    expect(within(dialog).getByText('Google Kalender')).toBeVisible();
    expect(within(dialog).getByText(/14\. Januar 2027.*09:00.*10:30/)).toBeVisible();
    expect(location()).toContain('/meetings/kalender/mein');
  });

  it('says Jänner in Austria, in the calendar, the mini month and a dialog', async () => {
    useAuthStore.setState({ locale: 'de-AT' });
    respond(view());
    const { user } = await mount();

    expect(await screen.findByText(/11\.–17\. Jänner 2027/)).toBeVisible();
    expect(screen.getByRole('grid', { name: /Jänner 2027/ })).toBeVisible();
    await user.click(screen.getByText('Fraktion'));
    const dialog = await screen.findByRole('dialog', { name: 'Fraktion' });
    expect(within(dialog).getByText(/14\. Jänner 2027.*09:00/)).toBeVisible();
    expect(screen.queryByText(/Januar/)).not.toBeInTheDocument();
  });

  it('lists the appointments first, then the own calendars, then the other kinds', async () => {
    server.use(ownCalendarsAre({ id: 'c1', name: 'Vorstand', color: 'purple' }));
    respond(view());
    await mount();

    await screen.findByRole('checkbox', { name: 'Vorstand' });
    const sidebar = within(screen.getByRole('complementary', { name: 'Kalenderauswahl' }));
    expect(
      sidebar.getAllByRole('checkbox').map((box) => box.closest('label')?.textContent)
    ).toEqual([
      'Termine',
      'Vorstand',
      'Aufnahmen',
      SCHEDULE_POLL_COPY.plural,
      'Aufgaben',
      'Google',
    ]);
  });

  it('does not claim an empty list while a calendar is missing', async () => {
    respond(view({ entries: [], unavailable: ['microsoft-calendar'] }));
    await mount();

    await screen.findByRole('alert');
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(screen.queryByText('Keine Termine in diesem Zeitraum')).not.toBeInTheDocument();
  });

  it.each(['liste', 'woche'])(
    'says once, in the view „%s“, that all calendars are unticked',
    async (ansicht) => {
      respond(view());
      const { user } = await mount(`/meetings/kalender/mein?ansicht=${ansicht}&datum=2027-01-12`);
      await screen.findByText('Fraktion');

      for (const name of [
        'Aufnahmen',
        SCHEDULE_POLL_COPY.plural,
        'Aufgaben',
        'Termine',
        'Google',
      ]) {
        await user.click(screen.getByRole('checkbox', { name }));
      }

      await waitFor(() => expect(screen.queryByText('Fraktion')).not.toBeInTheDocument());
      expect(screen.getAllByText('Alle Kalender sind ausgeblendet.')).toHaveLength(1);
      expect(screen.queryByText('Keine Termine in diesem Zeitraum')).not.toBeInTheDocument();
    }
  );

  it('does not say „all“ while the connected calendars are not known', async () => {
    useCalendarStore.setState({ hidden: ['recording', 'poll', 'card', 'event'] });
    respond(view({ entries: [], connected: null }));
    await mount();

    await screen.findByText('Ob Kalender verbunden sind, ist gerade nicht bekannt.');
    expect(screen.queryByText('Alle Kalender sind ausgeblendet.')).not.toBeInTheDocument();
  });

  it('says nothing about an empty list while every listed calendar is unticked', async () => {
    useCalendarStore.setState({ hidden: ['recording', 'poll', 'card', 'event'] });
    respond(view({ entries: [], connected: null }));
    await mount();

    await screen.findByText('Ob Kalender verbunden sind, ist gerade nicht bekannt.');
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(screen.queryByText('Keine Termine in diesem Zeitraum')).not.toBeInTheDocument();
  });

  it('asks once for all its calendars, and not again for a tick', async () => {
    let calls = 0;
    server.use(
      calendarGet(API, () => {
        calls += 1;
        return HttpResponse.json(view());
      })
    );
    const { user } = await mount();
    await screen.findByText('Pressemitteilung');

    await user.click(screen.getByRole('checkbox', { name: 'Aufgaben' }));
    await waitFor(() => expect(screen.queryByText('Pressemitteilung')).not.toBeInTheDocument());
    await user.click(screen.getByRole('checkbox', { name: 'Aufgaben' }));

    expect(await screen.findByText('Pressemitteilung')).toBeVisible();
    expect(calls).toBe(1);
  });

  const openExternal = async () => {
    respond(view());
    const rendered = await mount();
    const title = await screen.findByText('Fraktion');
    const opener = title.closest<HTMLElement>('[tabindex="0"]')!;
    act(() => opener.focus());
    await rendered.user.keyboard('{Enter}');
    await screen.findByRole('dialog', { name: 'Fraktion' });
    return { ...rendered, opener };
  };

  it('gives the focus back to the entry after its dialog', async () => {
    const { user, opener } = await openExternal();

    await user.keyboard('{Escape}');

    await waitFor(() => expect(opener).toHaveFocus());
  });

  it('gives the focus to the calendar if the entry is gone by then', async () => {
    const { user } = await openExternal();
    await act(async () => useCalendarStore.setState({ hidden: ['google-calendar'] }));
    await waitFor(() => expect(screen.queryByTitle('Fraktion')).not.toBeInTheDocument());

    await user.keyboard('{Escape}');

    await waitFor(() => expect(screen.getByRole('region', { name: 'Kalender' })).toHaveFocus());
  });

  it.each([
    ['loads', () => new Promise<never>(() => {})],
    ['fails', () => HttpResponse.json({ error: 'kaputt' }, { status: 500 })],
  ])('keeps the connected calendars while another range %s', async (_, answer) => {
    let calls = 0;
    server.use(
      calendarGet(API, () => {
        calls += 1;
        return calls === 1 ? HttpResponse.json(view()) : answer();
      })
    );
    const { user } = await mount();
    await screen.findByRole('checkbox', { name: 'Google' });

    await user.click(screen.getByRole('button', { name: 'Nächste Woche' }));
    await waitFor(() => expect(calls).toBe(2));
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));

    expect(screen.getByRole('checkbox', { name: 'Google' })).toBeVisible();
  });

  // August 2027 begins on a Sunday: its month is the longest range there is, six weeks.
  it.each(['tag', 'woche', 'monat', 'liste'])(
    'asks for a range the API answers in „%s“',
    async (ansicht) => {
      respond(view({ entries: [] }));
      await mount(`/meetings/kalender/mein?ansicht=${ansicht}&datum=2027-08-10`);

      expect(await screen.findByRole('checkbox', { name: 'Google' })).toBeVisible();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    }
  );

  it('writes the week numbers of the month with a space', async () => {
    respond(view({ entries: [] }));
    await mount('/meetings/kalender/mein?ansicht=monat&datum=2027-01-12');

    expect((await screen.findAllByText(/^KW\s2$/)).length).toBeGreaterThan(0);
  });

  it('says which calendar is unreadable and asks again', async () => {
    let calls = 0;
    server.use(
      calendarGet(API, () => {
        calls += 1;
        return HttpResponse.json(
          view(calls === 1 ? { unavailable: ['microsoft-calendar'] } : { unavailable: [] })
        );
      })
    );
    const { user } = await mount();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Outlook ist gerade nicht lesbar. Termine von dort fehlen.');
    await user.click(within(alert).getByRole('button', { name: 'Nochmal versuchen' }));

    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    expect(calls).toBe(2);
  });

  it('says that the calendar could not be loaded, not that nothing is connected', async () => {
    server.use(calendarGet(API, () => HttpResponse.json({ error: 'kaputt' }, { status: 500 })));
    await mount();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Der Kalender konnte nicht geladen werden.'
    );
    expect(screen.queryByText(/Verbinde deinen Kalender/)).not.toBeInTheDocument();
    expect(screen.queryByText('Keine Termine in diesem Zeitraum')).not.toBeInTheDocument();
  });

  it('names an empty range', async () => {
    respond(view({ entries: [] }));
    await mount();

    expect(await screen.findByText('Keine Termine in diesem Zeitraum')).toBeVisible();
  });

  it('points to the connectors while no calendar is connected', async () => {
    respond(view({ connected: [] }));
    await mount();

    const link = await screen.findByRole('link', {
      name: 'Verbinde deinen Kalender, um auch diese Termine zu sehen.',
    });
    expect(link).toHaveAttribute('href', '/settings/konnektoren');
  });

  it('says that the connections are not known instead of asking to connect', async () => {
    respond(view({ entries: [], connected: null }));
    await mount();

    expect(
      await screen.findByText('Ob Kalender verbunden sind, ist gerade nicht bekannt.')
    ).toBeVisible();
    expect(screen.queryByText(/Verbinde deinen Kalender/)).not.toBeInTheDocument();
  });

  it('lists only the connected calendars, and an unreadable one by name', async () => {
    respond(view({ entries: [], connected: null, unavailable: ['microsoft-calendar'] }));
    await mount();

    expect(await screen.findByRole('checkbox', { name: /Outlook.*nicht lesbar/ })).toBeVisible();
    expect(screen.queryByRole('checkbox', { name: /Google/ })).not.toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Aufnahmen' })).toBeChecked();
  });

  it('folds a group of calendars', async () => {
    respond(view());
    const { user } = await mount();
    await screen.findByRole('checkbox', { name: 'Google' });

    await user.click(screen.getByRole('button', { name: 'Meine Kalender' }));

    expect(screen.queryByRole('checkbox', { name: 'Aufnahmen' })).not.toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Google' })).toBeVisible();
  });

  it('moves the calendar to the day chosen in the mini month', async () => {
    const asked: string[] = [];
    server.use(
      calendarGet(API, ({ request }) => {
        asked.push(new URL(request.url).search);
        return HttpResponse.json(view());
      })
    );
    const { user } = await mount();
    await screen.findByText('Fraktion');
    const day = (name: RegExp) =>
      within(screen.getByRole('grid', { name: /Januar 2027/ })).getByRole('button', { name });

    // Within the shown week: only the mark and the address move.
    await user.click(day(/14\. Januar/));
    await waitFor(() => expect(location()).toContain('datum=2027-01-14'));
    expect(asked).toHaveLength(1);

    await user.click(day(/27\. Januar/));
    await waitFor(() => expect(asked).toContain('?from=2027-01-25&to=2027-02-01'));
    expect(location()).toContain('datum=2027-01-27');
    expect(day(/27\. Januar/).closest('[data-selected="true"]')).not.toBeNull();
  });

  it('lets the mini month follow the calendar', async () => {
    respond(view({ entries: [] }));
    const { user } = await mount('/meetings/kalender/mein?ansicht=monat&datum=2027-01-12');
    await screen.findByRole('grid', { name: /Januar 2027/ });

    await user.click(screen.getByRole('button', { name: 'Nächster Monat' }));

    expect(await screen.findByRole('grid', { name: /Februar 2027/ })).toBeVisible();
  });

  it('always shows the sidebar, without a button to fold it', async () => {
    respond(view());
    await mount();

    const sidebar = screen.getByRole('complementary', { name: 'Kalenderauswahl' });
    expect(within(sidebar).getByRole('grid', { name: /Januar 2027/ })).toBeVisible();
    expect(within(sidebar).queryByRole('button', { name: 'Neu' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Kalenderauswahl' })).not.toBeInTheDocument();
  });

  it.each([
    ['a phone', 375],
    ['an upright tablet', 820],
  ])('keeps the selection behind a button on %s, without the mini month', async (_, width) => {
    window.innerWidth = width;
    respond(view({ connected: [], entries: [] }));
    const { user } = await mount();

    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Kalender auswählen' }));
    const selection = await screen.findByRole('dialog', { name: 'Kalenderauswahl' });
    expect(within(selection).getByRole('checkbox', { name: 'Aufgaben' })).toBeChecked();
    expect(
      await within(selection).findByRole('link', { name: /Verbinde deinen Kalender/ })
    ).toBeVisible();
    expect(screen.queryByRole('grid', { name: /Januar 2027/ })).not.toBeInTheDocument();
  });

  it('shows week numbers and opens a day from its heading', async () => {
    respond(view());
    const { user } = await mount('/meetings/kalender/mein?ansicht=woche&datum=2027-01-12');
    await screen.findByText('Fraktion');

    await user.click(screen.getByRole('link', { name: /13\. Januar 2027/ }));

    await waitFor(() => expect(location()).toContain('ansicht=tag&datum=2027-01-13'));
  });

  it('keeps a switched-off calendar hidden', async () => {
    respond(view());
    const first = await mount();

    await screen.findByText('Pressemitteilung');
    await first.user.click(screen.getByRole('checkbox', { name: 'Aufgaben' }));
    await waitFor(() => expect(screen.queryByText('Pressemitteilung')).not.toBeInTheDocument());
    expect(screen.getByText('Klausur')).toBeVisible();
    // Stored is what is switched off, so a new calendar shows by itself.
    expect(localStorage.getItem('gruenerator-kalender')).toContain('"hidden":["card"]');
    first.unmount();

    await mount();
    expect(await screen.findByText('Klausur')).toBeVisible();
    expect(screen.getByRole('checkbox', { name: 'Aufgaben' })).not.toBeChecked();
    expect(screen.queryByText('Pressemitteilung')).not.toBeInTheDocument();
  });

  it('keeps notices and entries of the shown week when an older answer arrives last', async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let isAnswered = false;
    const week = (day: string, title: string, unavailable: CalendarView['unavailable']) =>
      view({
        unavailable,
        entries: [
          entry({
            source: 'poll',
            title,
            start: `${day}T10:00:00.000Z`,
            end: `${day}T11:00:00.000Z`,
          }),
        ],
      });
    server.use(
      calendarGet(API, async ({ request }) => {
        const from = new URL(request.url).searchParams.get('from');
        if (from === '2027-01-18') {
          await held;
          isAnswered = true;
          return HttpResponse.json(week('2027-01-19', 'Zweite Woche', ['microsoft-calendar']));
        }
        if (from === '2027-01-25') {
          return HttpResponse.json(week('2027-01-26', 'Dritte Woche', ['google-calendar']));
        }
        return HttpResponse.json(view());
      })
    );
    const { user } = await mount();
    await screen.findByText('Fraktion');

    await user.click(screen.getByRole('button', { name: 'Nächste Woche' }));
    await user.click(screen.getByRole('button', { name: 'Nächste Woche' }));
    await screen.findByText('Dritte Woche');
    await act(async () => release());
    await waitFor(() => expect(isAnswered).toBe(true));
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));

    expect(screen.getByText('Dritte Woche')).toBeVisible();
    expect(screen.queryByText('Zweite Woche')).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Google Kalender');
    expect(screen.getByRole('alert')).not.toHaveTextContent('Outlook');
  });

  it('keeps view and date in the address', async () => {
    respond(view());
    const { user } = await mount();
    await screen.findByText('Fraktion');
    expect(location()).toBe(ROUTE);

    await user.click(screen.getByRole('tab', { name: 'Monat' }));

    await waitFor(() =>
      expect(location()).toBe('/meetings/kalender/mein?ansicht=monat&datum=2027-01-12')
    );
  });

  it.each([
    [1280, 'woche', ['Tag', 'Woche', 'Monat', 'Jahr', 'Liste']],
    [1024, 'woche', ['Tag', 'Woche', 'Monat', 'Liste']],
    [375, 'monat', ['Monat', '3 Tage', 'Liste']],
  ])('starts at %i px with the view „%s“', async (width, ansicht, tabs) => {
    window.innerWidth = width;
    respond(view({ entries: [] }));
    await mount('/meetings/kalender/mein');

    await waitFor(() => expect(location()).toContain(`ansicht=${ansicht}&datum=`));
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(tabs);
  });

  it('has no accessibility violations', async () => {
    respond(view({ unavailable: ['microsoft-calendar'], connected: [] }));
    const { container } = await mount();
    await screen.findByText('Fraktion');

    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('CalendarPage, the year', () => {
  const YEAR = '/meetings/kalender/mein?ansicht=jahr&datum=2027-01-12';
  const inMonths = [
    entry({
      source: 'card',
      title: 'Plakate',
      allDay: true,
      start: '2027-02-10',
      end: '2027-02-11',
      path: '/boards/redaktion',
    }),
    entry({
      source: 'recording',
      title: 'Jahreshauptversammlung',
      start: '2027-11-10T17:00:00.000Z',
      end: '2027-11-10T18:00:00.000Z',
      path: '/meetings/jhv-abc123',
    }),
  ];
  const asked: string[] = [];
  // A year's rows are as high as the measured month, and jsdom measures nothing, so
  // FullCalendar keeps the entries of the year `visibility: hidden`.
  const findEntry = (title: string) => screen.findByText(title);
  const dayOf = (title: HTMLElement) => title.closest('[data-date]')?.getAttribute('data-date');

  beforeEach(() => {
    asked.length = 0;
    server.use(
      calendarGet(API, ({ request }) => {
        asked.push(new URL(request.url).search);
        return HttpResponse.json(view({ entries: inMonths }));
      })
    );
  });

  it('shows the whole year with one request', async () => {
    await mount(YEAR);

    expect(dayOf(await findEntry('Plakate'))).toBe('2027-02-10');
    expect(dayOf(await findEntry('Jahreshauptversammlung'))).toBe('2027-11-10');
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(asked).toEqual(['?from=2027-01-01&to=2028-01-01']);
    expect(screen.getByRole('button', { name: 'Vorheriges Jahr' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Nächstes Jahr' })).toBeVisible();
    expect(screen.getByRole('tab', { name: 'Jahr' })).toHaveAttribute('aria-selected', 'true');
  });

  it('is reached by the toolbar, between month and list', async () => {
    const { user } = await mount('/meetings/kalender/mein?ansicht=monat&datum=2027-01-12');

    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      'Tag',
      'Woche',
      'Monat',
      'Jahr',
      'Liste',
    ]);
    await user.click(screen.getByRole('tab', { name: 'Jahr' }));

    expect(dayOf(await findEntry('Jahreshauptversammlung'))).toBe('2027-11-10');
    await waitFor(() => expect(location()).toContain('ansicht=jahr'));
  });

  it('leads from a month title to that month', async () => {
    // Titles are links only with months side by side, which needs a width.
    const width = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockReturnValue({ width: 1200, height: 800 } as DOMRect);
    layout.isMeasured = true;
    try {
      const { user } = await mount(YEAR);
      await findEntry('Plakate');

      await user.click(screen.getByRole('link', { name: 'Gehe zu November 2027' }));

      await waitFor(() => expect(location()).toContain('ansicht=monat&datum=2027-11-01'));
    } finally {
      layout.isMeasured = false;
      width.mockRestore();
    }
  });

  it('says that it is loading instead of showing an empty year', async () => {
    let answer = () => {};
    server.use(
      calendarGet(API, async () => {
        await new Promise<void>((resolve) => (answer = resolve));
        return HttpResponse.json(view({ entries: inMonths }));
      })
    );
    await mount(YEAR);

    expect(await screen.findByText('Wird geladen …')).toBeVisible();
    act(() => answer());
    await findEntry('Plakate');
    await waitFor(() => expect(screen.queryByText('Wird geladen …')).not.toBeInTheDocument());
  });

  it('announces the loading and says it over the calendar, without pushing it down', async () => {
    let answer = () => {};
    server.use(
      calendarGet(API, async () => {
        await new Promise<void>((resolve) => (answer = resolve));
        return HttpResponse.json(view({ entries: inMonths }));
      })
    );
    renderWithProviders(
      <>
        <Announcer />
        <CalendarPage />
      </>,
      { route: YEAR }
    );
    const calendar = screen.getByRole('region', { name: 'Kalender' });

    expect(await within(calendar).findByText('Wird geladen …')).toBeVisible();
    await waitFor(() =>
      expect(document.querySelector('[data-announcer="polite"]')).toHaveTextContent(
        'Wird geladen …'
      )
    );
    act(() => answer());
  });

  it('names a source it could not read', async () => {
    respond(view({ entries: [], unavailable: ['microsoft-calendar'] }));
    await mount(YEAR);

    expect(await screen.findByRole('alert')).toHaveTextContent('Outlook');
  });

  it('has no accessibility violations', async () => {
    const { container } = await mount(YEAR);
    await findEntry('Plakate');

    expect(await axe(container)).toHaveNoViolations();
  }, 30_000);
});
