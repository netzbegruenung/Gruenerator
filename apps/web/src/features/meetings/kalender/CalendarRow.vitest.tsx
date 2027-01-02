import { SCHEDULE_POLL_COPY } from '@gruenerator/contracts';
import { type CalendarEntry, type CalendarView } from '@gruenerator/contracts';
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { act, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { server } from '../../../test/msw-server';
import { axe, renderWithProviders, screen } from '../../../test-utils';
import MeetingsPage from '../MeetingsPage';

import {
  PROJECTS_API,
  calendarGet,
  project,
  projectApi,
  projectView,
  projectsAre,
  signInAsAdmin,
  signInWithCalendarOnly,
} from './testProjects';

vi.mock('../../../components/common/LoginRequired/withAuthRequired', () => ({
  default: (Component: unknown) => Component,
}));

const API = 'http://localhost/api/calendar';

const entry = (title: string, start: string, end: string, allDay = false): CalendarEntry => ({
  id: title,
  source: 'poll',
  title,
  allDay,
  start,
  end,
  path: null,
  calendarId: null,
  editable: false,
});

const view = (over: Partial<CalendarView> = {}): CalendarView => ({
  entries: [],
  unavailable: [],
  connected: [],
  subscriptions: [],
  ...over,
});

const respond = (body: CalendarView) => server.use(calendarGet(API, () => HttpResponse.json(body)));

/** Only the calendars are asked: every other request fails the run. */
async function mount() {
  const rendered = renderWithProviders(<MeetingsPage />, { route: '/meetings/kalender' });
  await act(async () => {});
  return rendered;
}

const row = () => screen.getByRole('link', { name: /Mein Kalender/ });

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});

beforeEach(() => {
  signInAsAdmin();
  // Saturday, 10:00 in Berlin.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-26T09:00:00.000Z') });
  server.use(projectsAre());
});
afterEach(() => {
  vi.useRealTimers();
});

describe('with the calendar unlocked, but not meetings', () => {
  it('shows neither recordings nor polls, in the tabs and under „Neu“', async () => {
    server.use(signInWithCalendarOnly());
    respond(view());
    const { user } = await mount();
    expect(await screen.findByRole('link', { name: /^Kalender/ })).toBeTruthy();
    expect(row()).toBeTruthy();
    for (const name of ['Zuletzt', 'Aufnahmen', SCHEDULE_POLL_COPY.plural]) {
      expect(screen.queryByRole('link', { name })).toBeNull();
    }
    await user.click(screen.getByRole('button', { name: /Neu/ }));
    expect((await screen.findAllByRole('menuitem')).map((item) => item.textContent)).toEqual([
      'Reisekosten',
    ]);
  });
});

describe('the tab „Kalender“', () => {
  it('lists the own calendar with a link and asks for today and the 30 days after', async () => {
    const asked: string[] = [];
    server.use(
      calendarGet(API, ({ request }) => {
        asked.push(new URL(request.url).search);
        return HttpResponse.json(view());
      })
    );
    await mount();

    expect(await screen.findByText('Keine Termine in den nächsten 30 Tagen')).toBeVisible();
    expect(row()).toHaveAttribute('href', '/meetings/kalender/mein');
    expect(screen.getByRole('link', { name: /^Kalender\s*Testphase$/ })).toHaveAttribute(
      'aria-current',
      'page'
    );
    expect(asked).toEqual(['?from=2026-12-26&to=2027-01-26']);
  });

  it.each([
    [
      'the first one that has not ended',
      [
        entry('Vorbei', '2026-12-26T07:00:00.000Z', '2026-12-26T08:00:00.000Z'),
        entry('Später', '2026-12-28T17:00:00.000Z', '2026-12-28T18:00:00.000Z'),
        entry('Vorstandssitzung', '2026-12-28T08:00:00.000Z', '2026-12-28T09:00:00.000Z'),
      ],
      'Nächster Termin: Mo, 28. Dez · Vorstandssitzung',
    ],
    [
      'a running one',
      [entry('Klausur', '2026-12-24', '2026-12-28', true)],
      'Nächster Termin: Heute · Klausur',
    ],
    [
      'tomorrow',
      [entry('Fraktion', '2026-12-27T17:00:00.000Z', '2026-12-27T18:00:00.000Z')],
      'Nächster Termin: Morgen · Fraktion',
    ],
  ])('names %s', async (_, entries, text) => {
    respond(view({ entries }));
    await mount();

    expect(await screen.findByText(text)).toBeVisible();
  });

  it('names an unreadable source instead of saying that there is nothing', async () => {
    respond(view({ unavailable: ['microsoft-calendar', 'card'] }));
    await mount();

    expect(await screen.findByText('Nicht lesbar: Outlook, Aufgaben')).toBeVisible();
    expect(screen.queryByText(/Keine Termine/)).not.toBeInTheDocument();
  });

  it('names an unreadable source after the next appointment', async () => {
    respond(
      view({
        unavailable: ['google-calendar'],
        entries: [entry('Fraktion', '2026-12-27T17:00:00.000Z', '2026-12-27T18:00:00.000Z')],
      })
    );
    await mount();

    expect(
      await screen.findByText('Nächster Termin: Morgen · Fraktion · Nicht lesbar: Google')
    ).toBeVisible();
  });

  it('says that the calendar could not be loaded', async () => {
    server.use(calendarGet(API, () => HttpResponse.json({ error: 'kaputt' }, { status: 500 })));
    await mount();

    expect(await screen.findByText('Der Kalender konnte nicht geladen werden.')).toBeVisible();
    expect(screen.queryByText(/Keine Termine/)).not.toBeInTheDocument();
  });

  it('filters the rows by name', async () => {
    respond(view());
    const { user } = await mount();

    await user.type(screen.getByRole('searchbox'), 'xyz');

    expect(await screen.findByText(/Nichts gefunden/)).toBeVisible();
    expect(screen.queryByRole('link', { name: /Mein Kalender/ })).not.toBeInTheDocument();
  });

  it('has no accessibility violations', async () => {
    respond(view());
    const { container } = await mount();
    await screen.findByText(/Keine Termine/);

    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('the calendars of the projects in the list', () => {
  const rows = () => screen.getAllByRole('link', { name: /Kalender|Projekt/ }).slice(-3);

  it('follow „Mein Kalender“ by name, each with its next appointment', async () => {
    const asked: string[] = [];
    respond(view());
    server.use(
      projectsAre(
        project('Ortsverband', { slug_suffix: 'Cd4yL8' }),
        project('Klimaschutz'),
        project('Grünerator', { is_system: true }),
        project('Alt', { archived_at: '2026-01-01T00:00:00.000Z' })
      ),
      calendarGet(projectApi('id-Klimaschutz'), ({ request }) => {
        asked.push(new URL(request.url).search);
        return HttpResponse.json(
          projectView([entry('Klimarunde', '2026-12-27T17:00:00.000Z', '2026-12-27T18:00:00.000Z')])
        );
      }),
      calendarGet(projectApi('id-Ortsverband'), () => HttpResponse.json(projectView([], ['card'])))
    );
    await mount();

    await screen.findByText('Nächster Termin: Morgen · Klimarunde');
    expect(await screen.findByText('Nicht lesbar: Aufgaben')).toBeVisible();
    const [mine, climate, local] = rows();
    expect(mine).toHaveAttribute('href', '/meetings/kalender/mein');
    expect(climate).toHaveAttribute('href', '/meetings/kalender/klimaschutz-Ab3xK9');
    expect(climate).toHaveTextContent('Klimaschutz');
    expect(climate).toHaveTextContent('Projekt');
    expect(local).toHaveAttribute('href', '/meetings/kalender/ortsverband-Cd4yL8');
    expect(screen.queryByText('Grünerator')).not.toBeInTheDocument();
    expect(screen.queryByText('Alt')).not.toBeInTheDocument();
    expect(asked).toEqual(['?from=2026-12-26&to=2027-01-26']);
  });

  it('keep the others when one cannot be loaded', async () => {
    respond(view());
    server.use(
      projectsAre(project('Klimaschutz'), project('Ortsverband')),
      calendarGet(projectApi('id-Klimaschutz'), () =>
        HttpResponse.json({ error: 'kaputt' }, { status: 500 })
      ),
      calendarGet(projectApi('id-Ortsverband'), () => HttpResponse.json(projectView()))
    );
    await mount();

    expect(await screen.findByText('Der Kalender konnte nicht geladen werden.')).toBeVisible();
    await waitFor(() =>
      expect(screen.getAllByText('Keine Termine in den nächsten 30 Tagen')).toHaveLength(2)
    );
  });

  it('are loaded a few at a time', async () => {
    let running = 0;
    let most = 0;
    let answered = 0;
    respond(view());
    const names = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
    server.use(
      projectsAre(...names.map((name) => project(name))),
      ...names.map((name) =>
        calendarGet(projectApi(`id-${name}`), async () => {
          running += 1;
          most = Math.max(most, running);
          await new Promise((resolve) => setTimeout(resolve, 20));
          running -= 1;
          answered += 1;
          return HttpResponse.json(projectView());
        })
      )
    );
    await mount();

    await waitFor(() => expect(answered).toBe(names.length));
    expect(most).toBe(3);
  });

  it('say that the projects could not be loaded and still list „Mein Kalender“', async () => {
    respond(view());
    server.use(
      http.get(PROJECTS_API, () => HttpResponse.json({ error: 'kaputt' }, { status: 500 }))
    );
    await mount();

    expect(await screen.findByRole('alert')).toHaveTextContent('Fehler beim Laden der Projekte.');
    expect(row()).toBeVisible();
  });
});
