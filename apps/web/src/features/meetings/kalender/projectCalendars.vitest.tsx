import { SCHEDULE_POLL_COPY } from '@gruenerator/contracts';
import { type CalendarEntry, type CalendarView } from '@gruenerator/contracts';
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { act, waitFor, within } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { server } from '../../../test/msw-server';
import { axe, renderWithProviders, screen } from '../../../test-utils';

import CalendarPage from './CalendarPage';
import { useCalendarStore } from './calendarStore';
import {
  PROJECTS_API,
  calendarGet,
  project,
  projectApi,
  projectView,
  projectsAre,
  ownCalendarsAre,
  signInAsAdmin,
} from './testProjects';

vi.mock('../../../components/common/LoginRequired/withAuthRequired', () => ({
  default: (Component: unknown) => Component,
}));

const API = 'http://localhost/api/calendar';
const QUERY = '?ansicht=liste&datum=2027-01-12';
const MINE = `/meetings/kalender/mein${QUERY}`;
const CLIMATE = `/meetings/kalender/klimaschutz-Ab3xK9${QUERY}`;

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

const SHARED = entry({ source: 'recording', title: 'Vorstand', path: '/meetings/vorstand-abc123' });
const CLIMATE_ONLY = entry({ source: 'poll', title: 'Klimarunde', path: '/termine/klima' });

const ownView = (over: Partial<CalendarView> = {}): CalendarView => ({
  entries: [SHARED],
  unavailable: [],
  connected: [],
  subscriptions: [],
  ...over,
});

const own = (body: CalendarView) => calendarGet(API, () => HttpResponse.json(body));
const climate = (body: CalendarView) =>
  calendarGet(projectApi('id-Klimaschutz'), () => HttpResponse.json(body));
const broken = (url: string) =>
  calendarGet(url, () => HttpResponse.json({ error: 'kaputt' }, { status: 500 }));

const PROJECTS = [
  project('Ortsverband', { slug_suffix: 'Cd4yL8' }),
  project('Klimaschutz'),
  project('Grünerator', { is_system: true }),
  project('Alt', { archived_at: '2026-01-01T00:00:00.000Z' }),
];

function Location() {
  const { pathname, search } = useLocation();
  return <output data-testid="location">{pathname + search}</output>;
}

async function mount(route = MINE) {
  const rendered = renderWithProviders(
    <>
      <Location />
      <Routes>
        <Route path="/meetings/kalender/mein" element={<CalendarPage />} />
        <Route path="/meetings/kalender/:projekt" element={<CalendarPage />} />
      </Routes>
    </>,
    { route }
  );
  await act(async () => {});
  return rendered;
}

const box = (name: string | RegExp) => screen.getByRole('checkbox', { name });
const events = (title: string) => screen.queryAllByRole('link', { name: new RegExp(title) });
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)));

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});

beforeEach(() => {
  signInAsAdmin();
  server.use(ownCalendarsAre());
  useCalendarStore.setState({ hidden: [], projects: [] });
  localStorage.clear();
  window.innerWidth = 1280;
  server.use(projectsAre(...PROJECTS));
});

describe('the projects on „Mein Kalender“', () => {
  it('lists them by name, unticked, and reads none', async () => {
    server.use(own(ownView()));
    await mount();

    await screen.findByRole('checkbox', { name: 'Klimaschutz' });
    const sidebar = screen.getByRole('complementary', { name: 'Kalenderauswahl' });
    const names = within(sidebar)
      .getAllByRole('checkbox')
      .map((input) => input.closest('label')!.textContent);
    expect(names).toEqual([
      'Termine',
      'Aufnahmen',
      SCHEDULE_POLL_COPY.plural,
      'Aufgaben',
      'Klimaschutz',
      'Ortsverband',
    ]);
    expect(box('Klimaschutz')).not.toBeChecked();
  });

  it('adds the entries of a ticked project, names it and remembers the tick', async () => {
    server.use(own(ownView()), climate(projectView([CLIMATE_ONLY])));
    const first = await mount();

    await first.user.click(await screen.findByRole('checkbox', { name: 'Klimaschutz' }));

    expect(
      await screen.findByRole('link', {
        name: new RegExp(`${SCHEDULE_POLL_COPY.name}, Projekt Klimaschutz:\\s*Klimarunde`),
      })
    ).toBeVisible();
    expect(localStorage.getItem('gruenerator-kalender')).toContain('"projects":["id-Klimaschutz"]');
    first.unmount();

    await mount();
    expect(await screen.findByRole('link', { name: /Klimarunde/ })).toBeVisible();
  });

  it('shows an entry of both once, and in the other one while one is unticked', async () => {
    useCalendarStore.setState({ projects: ['id-Klimaschutz'] });
    server.use(own(ownView()), climate(projectView([SHARED, CLIMATE_ONLY])));
    const { user } = await mount();
    await screen.findByRole('link', { name: /Klimarunde/ });
    await settle();

    expect(events('Vorstand')).toHaveLength(1);
    expect(events('Vorstand')[0]).toHaveAccessibleName(/Aufnahme:\s*Vorstand/);

    await user.click(box('Aufnahmen'));
    await waitFor(() =>
      expect(events('Vorstand')[0]).toHaveAccessibleName(/Projekt Klimaschutz:\s*Vorstand/)
    );
    expect(events('Vorstand')).toHaveLength(1);

    await user.click(box('Klimaschutz'));
    await waitFor(() => expect(events('Vorstand')).toHaveLength(0));

    await user.click(box('Aufnahmen'));
    await user.click(box('Klimaschutz'));
    await screen.findByRole('link', { name: /Klimarunde/ });
    await settle();
    expect(events('Vorstand')).toHaveLength(1);
    expect(events('Vorstand')[0]).toHaveAccessibleName(/Aufnahme:\s*Vorstand/);
  });

  it('shows an entry of two projects once, with the first by name', async () => {
    useCalendarStore.setState({ projects: ['id-Ortsverband', 'id-Klimaschutz'] });
    server.use(
      own(ownView({ entries: [] })),
      climate(projectView([CLIMATE_ONLY])),
      calendarGet(projectApi('id-Ortsverband'), () =>
        HttpResponse.json(projectView([CLIMATE_ONLY]))
      )
    );
    const { user } = await mount();
    await screen.findByRole('link', { name: /Klimarunde/ });
    await settle();

    expect(events('Klimarunde')).toHaveLength(1);
    expect(events('Klimarunde')[0]).toHaveAccessibleName(/Projekt Klimaschutz/);

    await user.click(box('Klimaschutz'));
    await waitFor(() =>
      expect(events('Klimarunde')[0]).toHaveAccessibleName(/Projekt Ortsverband/)
    );
    expect(events('Klimarunde')).toHaveLength(1);
  });

  it('keeps an entry in the project while the own calendar cannot be read', async () => {
    useCalendarStore.setState({ projects: ['id-Klimaschutz'] });
    server.use(broken(API), climate(projectView([SHARED])));
    await mount();

    expect(await screen.findByRole('link', { name: /Vorstand/ })).toBeVisible();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Der Kalender konnte nicht geladen werden.'
    );
  });

  it('names a failing project and leaves the other calendars standing', async () => {
    useCalendarStore.setState({ projects: ['id-Klimaschutz'] });
    server.use(own(ownView()), broken(projectApi('id-Klimaschutz')));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await mount();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Der Kalender des Projekts „Klimaschutz“ konnte nicht geladen werden.'
    );
    expect(screen.getByRole('link', { name: /Vorstand/ })).toBeVisible();
    // A real error is still told.
    expect(warn).toHaveBeenCalledWith(
      'FullCalendar:',
      expect.stringContaining('Unhandled event source error'),
      expect.anything()
    );
    warn.mockRestore();
  });

  it('names what a project cannot read and claims no empty range', async () => {
    useCalendarStore.setState({ projects: ['id-Klimaschutz'] });
    server.use(own(ownView({ entries: [] })), climate(projectView([], ['poll'])));
    await mount();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      `Projekt „Klimaschutz“: ${SCHEDULE_POLL_COPY.plural} sind gerade nicht lesbar. Sie fehlen hier.`
    );
    await settle();
    expect(screen.queryByText('Keine Termine in diesem Zeitraum')).not.toBeInTheDocument();
  });

  it('says that the projects could not be loaded while one is ticked', async () => {
    useCalendarStore.setState({ projects: ['id-Klimaschutz'] });
    server.use(own(ownView({ entries: [] })), broken(PROJECTS_API));
    await mount();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Deine Projekte konnten nicht geladen werden. Ihre Termine fehlen hier.'
    );
    await settle();
    expect(screen.queryByText('Keine Termine in diesem Zeitraum')).not.toBeInTheDocument();
  });

  it('keeps what was hidden before projects could be ticked', async () => {
    localStorage.setItem(
      'gruenerator-kalender',
      JSON.stringify({ state: { hidden: ['card'] }, version: 1 })
    );

    await useCalendarStore.persist.rehydrate();

    expect(useCalendarStore.getState()).toMatchObject({ hidden: ['card'], projects: [] });
  });
});

describe('the calendar of a project', () => {
  it('lists the calendars of the project only and asks for it alone', async () => {
    const asked: string[] = [];
    server.use(
      calendarGet(projectApi('klimaschutz-Ab3xK9'), ({ request }) => {
        asked.push(new URL(request.url).search);
        return HttpResponse.json(projectView([CLIMATE_ONLY]));
      })
    );
    await mount(CLIMATE);

    expect(
      await screen.findByRole('link', {
        name: new RegExp(`${SCHEDULE_POLL_COPY.name}:\\s*Klimarunde`),
      })
    ).toBeVisible();
    expect(await screen.findByRole('heading', { name: 'Klimaschutz' })).toBeVisible();
    expect(screen.getAllByRole('checkbox')).toHaveLength(4);
    expect(screen.queryByText(/Verbinde deinen Kalender|Ob Kalender verbunden/)).toBeNull();
    // Only an appointment can be added here.
    expect(screen.getByRole('button', { name: 'Neu' })).toBeVisible();
    expect(asked).toEqual(['?from=2027-01-11&to=2027-01-18']);
  });

  it('hides a calendar here without hiding it on „Mein Kalender“', async () => {
    server.use(
      calendarGet(projectApi('klimaschutz-Ab3xK9'), () =>
        HttpResponse.json(projectView([CLIMATE_ONLY]))
      )
    );
    const { user } = await mount(CLIMATE);
    await screen.findByRole('link', { name: /Klimarunde/ });

    for (const name of ['Aufnahmen', SCHEDULE_POLL_COPY.plural, 'Aufgaben', 'Termine'])
      await user.click(box(name));

    await waitFor(() => expect(events('Klimarunde')).toHaveLength(0));
    expect(screen.getByText('Alle Kalender sind ausgeblendet.')).toBeVisible();
    expect(useCalendarStore.getState().hidden).toContain('project:Ab3xK9:poll');
    expect(useCalendarStore.getState().hidden).not.toContain('poll');
  });

  it('says that there is no such project', async () => {
    server.use(
      calendarGet(projectApi('klimaschutz-Ab3xK9'), () =>
        HttpResponse.json({ error: 'Projekt nicht gefunden.' }, { status: 404 })
      )
    );
    await mount(CLIMATE);

    expect(await screen.findByText('Projekt nicht gefunden.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Zu den Terminen' })).toHaveAttribute(
      'href',
      '/meetings/kalender'
    );
    expect(screen.queryByRole('region', { name: 'Kalender' })).not.toBeInTheDocument();
  });

  it('has no accessibility violations', async () => {
    server.use(
      calendarGet(projectApi('klimaschutz-Ab3xK9'), () =>
        HttpResponse.json(projectView([CLIMATE_ONLY], ['card']))
      )
    );
    const { container } = await mount(CLIMATE);
    await screen.findByRole('link', { name: /Klimarunde/ });

    expect(await axe(container)).toHaveNoViolations();
  });
});

/** A request that is answered when the test says so. */
function held(groupId: string, body: CalendarView) {
  const gate = { release: () => {}, calls: 0 };
  const released = new Promise<void>((resolve) => {
    gate.release = resolve;
  });
  const handler = calendarGet(projectApi(groupId), async () => {
    gate.calls += 1;
    await released;
    return HttpResponse.json(body);
  });
  return Object.assign(gate, { handler });
}

const CLIMATE_DAY = entry({
  source: 'card',
  title: 'Aktionstag',
  allDay: true,
  start: '2027-01-13',
  end: '2027-01-14',
});

describe('the name of a project in the grids', () => {
  it.each(['woche', 'monat'])('stands beside the title in „%s“, said once', async (ansicht) => {
    useCalendarStore.setState({ projects: ['id-Klimaschutz'] });
    server.use(own(ownView()), climate(projectView([CLIMATE_ONLY, CLIMATE_DAY])));
    await mount(`/meetings/kalender/mein?ansicht=${ansicht}&datum=2027-01-12`);

    for (const title of ['Klimarunde', 'Aktionstag']) {
      const [shown] = await screen.findAllByTitle(`${title} · Klimaschutz`);
      const event = shown!.closest<HTMLElement>('a, [tabindex="0"]')!;
      const names = within(event).getAllByText(/Klimaschutz/, { selector: '[aria-hidden]' });
      expect(names).toHaveLength(1);
      expect(names[0]).toBeInTheDocument();
      // A line of its own: behind a long title it would be cut off.
      expect(shown!.nextElementSibling).toBe(names[0]);
      expect(event.textContent!.indexOf(title)).toBeLessThan(
        event.textContent!.lastIndexOf('Klimaschutz')
      );
    }
    expect(screen.getByTitle('Vorstand')).not.toHaveTextContent('Klimaschutz');
  });

  it('is left out on the page of the project', async () => {
    server.use(
      calendarGet(projectApi('klimaschutz-Ab3xK9'), () =>
        HttpResponse.json(projectView([CLIMATE_ONLY]))
      )
    );
    await mount('/meetings/kalender/klimaschutz-Ab3xK9?ansicht=woche&datum=2027-01-12');

    const link = await screen.findByRole('link', { name: /Klimarunde/ });
    expect(link).not.toHaveTextContent('Klimaschutz');
  });
});

describe('the loading of several calendars', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows what is there while a project is still loading', async () => {
    useCalendarStore.setState({ projects: ['id-Klimaschutz'] });
    const nextWeek = entry({
      source: 'recording',
      title: 'Klausur',
      start: '2027-01-19T17:00:00.000Z',
      end: '2027-01-19T18:00:00.000Z',
    });
    let calls = 0;
    server.use(
      calendarGet(API, ({ request }) => {
        const from = new URL(request.url).searchParams.get('from');
        return HttpResponse.json(ownView({ entries: from === '2027-01-18' ? [nextWeek] : [] }));
      }),
      calendarGet(projectApi('id-Klimaschutz'), () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json(projectView([CLIMATE_ONLY]))
          : new Promise<never>(() => {});
      })
    );
    const { user } = await mount();
    await screen.findByRole('link', { name: /Klimarunde/ });
    await settle();

    await user.click(screen.getByRole('button', { name: 'Nächste Woche' }));

    expect(await screen.findByTitle('Klausur')).toBeVisible();
  });

  it('reads a few projects at a time, and the own calendar besides', async () => {
    const names = ['A', 'B', 'C', 'D', 'E'];
    const slow = names.map((name) => held(`id-${name}`, projectView()));
    const calls = () => slow.reduce((sum, { calls }) => sum + calls, 0);
    useCalendarStore.setState({ projects: names.map((name) => `id-${name}`) });
    server.use(
      own(ownView()),
      projectsAre(...names.map((name) => project(name))),
      ...slow.map(({ handler }) => handler)
    );
    await mount();

    expect(await screen.findByRole('link', { name: /Vorstand/ })).toBeVisible();
    await settle();
    expect(calls()).toBe(3);

    for (const { release } of slow) release();
    await waitFor(() => expect(calls()).toBe(5));
  });

  it('does not ask for a week that was left while it waited its turn', async () => {
    const names = ['A', 'B', 'C', 'D', 'E'];
    const asked: string[] = [];
    let release = () => {};
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    useCalendarStore.setState({ projects: names.map((name) => `id-${name}`) });
    server.use(
      own(ownView()),
      projectsAre(...names.map((name) => project(name))),
      ...names.map((name) =>
        calendarGet(projectApi(`id-${name}`), async ({ request }) => {
          asked.push(new URL(request.url).searchParams.get('from')!);
          await released;
          return HttpResponse.json(projectView());
        })
      )
    );
    const warn = vi.spyOn(console, 'warn');
    const { user } = await mount();
    await waitFor(() => expect(asked).toHaveLength(3));

    await user.click(screen.getByRole('button', { name: 'Nächste Woche' }));
    await settle();
    release();

    await waitFor(() => expect(asked.filter((from) => from === '2027-01-18')).toHaveLength(5));
    expect(asked.filter((from) => from === '2027-01-11')).toHaveLength(3);
    await settle();
    // Cancelling the queued loads is not an error.
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('asks a ticked project for the next week too', async () => {
    useCalendarStore.setState({ projects: ['id-Klimaschutz'] });
    const asked: string[] = [];
    server.use(
      own(ownView({ entries: [] })),
      calendarGet(projectApi('id-Klimaschutz'), ({ request }) => {
        asked.push(new URL(request.url).search);
        return HttpResponse.json(projectView([CLIMATE_ONLY]));
      })
    );
    const { user } = await mount();
    await screen.findByRole('link', { name: /Klimarunde/ });

    await user.click(screen.getByRole('button', { name: 'Nächste Woche' }));

    await waitFor(() =>
      expect(asked).toEqual(['?from=2027-01-11&to=2027-01-18', '?from=2027-01-18&to=2027-01-25'])
    );
  });

  it('drops a project unticked while its request runs', async () => {
    useCalendarStore.setState({ projects: ['id-Klimaschutz'] });
    const slow = held('id-Klimaschutz', projectView([CLIMATE_ONLY], ['card']));
    server.use(own(ownView()), slow.handler);
    const { user } = await mount();
    await waitFor(() => expect(slow.calls).toBe(1));

    await user.click(box('Klimaschutz'));
    slow.release();
    await settle();

    expect(events('Klimarunde')).toHaveLength(0);
    expect(events('Vorstand')).toHaveLength(1);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps a project in place when a calendar above it is unticked', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-12T09:00:00.000Z') });
    useCalendarStore.setState({ projects: ['id-Klimaschutz'] });
    let calls = 0;
    server.use(
      own(ownView()),
      calendarGet(projectApi('id-Klimaschutz'), () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json(projectView([CLIMATE_ONLY]))
          : new Promise<never>(() => {});
      })
    );
    const { user } = await mount();
    await screen.findByRole('link', { name: /Klimarunde/ });
    await settle();

    // Long enough that the answer counts as old.
    vi.setSystemTime(new Date('2027-01-12T09:02:00.000Z'));
    await user.click(box('Aufgaben'));
    await settle();

    expect(events('Klimarunde')).toHaveLength(1);
    expect(calls).toBe(1);
  });
});

describe('a project below one that is still loading', () => {
  const LOCAL = entry({ source: 'poll', title: 'Ortstermin', path: '/termine/ort' });

  it.each([
    ['in the same range', 'liste', null],
    ['after the month was narrowed to the week', 'monat', 'Woche'],
  ])('stays on screen %s', async (_, ansicht, narrow) => {
    useCalendarStore.setState({ projects: ['id-Ortsverband'] });
    const slow = held('id-Klimaschutz', projectView([CLIMATE_ONLY]));
    let calls = 0;
    server.use(
      own(ownView({ entries: [] })),
      slow.handler,
      calendarGet(projectApi('id-Ortsverband'), () => {
        calls += 1;
        return calls === 1 ? HttpResponse.json(projectView([LOCAL])) : new Promise<never>(() => {});
      })
    );
    const { user } = await mount(`/meetings/kalender/mein?ansicht=${ansicht}&datum=2027-01-12`);
    await screen.findByTitle('Ortstermin · Ortsverband');
    await settle();
    if (narrow) {
      await user.click(screen.getByRole('tab', { name: narrow }));
      await settle();
    }

    await user.click(box('Klimaschutz'));
    await waitFor(() => expect(slow.calls).toBe(1));
    await settle();

    expect(screen.getByTitle('Ortstermin · Ortsverband')).toBeInTheDocument();
    slow.release();
    expect(await screen.findByTitle('Klimarunde · Klimaschutz')).toBeInTheDocument();
  });
});

describe('a project reached by its id', () => {
  it('shares its ticks with the address of its name', async () => {
    server.use(climate(projectView([CLIMATE_ONLY])));
    const { user } = await mount(`/meetings/kalender/id-Klimaschutz${QUERY}`);
    await screen.findByRole('heading', { name: 'Klimaschutz' });
    await screen.findByRole('link', { name: /Klimarunde/ });

    await user.click(box('Aufnahmen'));

    expect(useCalendarStore.getState().hidden).toEqual(['project:Ab3xK9:recording']);
  });
});
