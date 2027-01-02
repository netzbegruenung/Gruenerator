import { type CalendarEntry, type CalendarView } from '@gruenerator/contracts';
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { Announcer } from '@gruenerator/ui';
import { act, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { Route, Routes, useLocation } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAuthStore } from '../../../stores/authStore';
import { server } from '../../../test/msw-server';
import { axe, renderWithProviders, screen } from '../../../test-utils';

import CalendarPage from './CalendarPage';
import { useCalendarStore } from './calendarStore';
import {
  calendarGet,
  OWN_CALENDARS_API,
  ownCalendarsAre,
  project,
  projectApi,
  PROJECTS_API,
  projectsAre,
  projectView,
  signInAsAdmin,
} from './testProjects';
import { viewFor } from './useCalendarAddress';

vi.mock('../../../components/common/LoginRequired/withAuthRequired', () => ({
  default: (Component: unknown) => Component,
}));

const API = 'http://localhost/api/calendar';
const PHONE = 375;
const TABLET = 1024;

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

const ENTRIES = [
  entry({ source: 'recording', title: 'Vorstandssitzung', path: '/meetings/vorstand-abc123' }),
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

/** `matchMedia` of the setup tells nobody of a change; a resized window does. */
const watchers = new Set<() => void>();
const matchMedia = window.matchMedia;
window.matchMedia = (query) => {
  const list = matchMedia(query);
  const add = list.addEventListener.bind(list);
  list.addEventListener = (type: string, listener: EventListener) => {
    watchers.add(() => listener(new Event(type)));
    add(type, listener);
  };
  return list;
};
const resize = (width: number) =>
  act(async () => {
    window.innerWidth = width;
    watchers.forEach((tell) => tell());
  });

function Location() {
  const { pathname, search } = useLocation();
  return <output data-testid="location">{pathname + search}</output>;
}
const location = () => screen.getByTestId('location').textContent;

async function mount(route: string) {
  const rendered = renderWithProviders(
    <>
      <Location />
      <Announcer />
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
const MONTH = '/meetings/kalender/mein?ansicht=monat&datum=2027-01-12';
const day = (name: string) => screen.getByRole('link', { name: new RegExp(`^${name}`) });

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});

beforeEach(() => {
  server.use(ownCalendarsAre(), projectsAre());
  useCalendarStore.setState({ hidden: [], projects: [] });
  localStorage.clear();
  signInAsAdmin();
  useAuthStore.setState({ locale: 'de-DE' });
  window.innerWidth = PHONE;
});

describe('the views of the layouts', () => {
  it.each([
    ['phone', 'woche', 'timeGridThreeDay'],
    ['phone', 'tag', 'timeGridThreeDay'],
    ['phone', 'jahr', 'dayGridMonth'],
    ['phone', 'liste', 'listWeeks'],
    ['tablet', 'dreitage', 'timeGridWeek'],
    ['tablet', 'jahr', 'dayGridMonth'],
    ['tablet', 'tag', 'timeGridDay'],
    ['tablet', 'liste', 'listWeeks'],
    ['desktop', 'dreitage', 'timeGridWeek'],
    ['desktop', 'jahr', 'multiMonthYear'],
    ['desktop', 'liste', 'listWeek'],
  ] as const)('%s opens „%s“ as %s', (kind, name, expected) => {
    expect(viewFor(name, kind)).toBe(expected);
  });

  it('asks for three days from the chosen one, and pages by three', async () => {
    const asked: string[] = [];
    server.use(
      calendarGet(API, ({ request }) => {
        asked.push(new URL(request.url).search);
        return HttpResponse.json(view({ entries: [] }));
      })
    );
    const { user } = await mount('/meetings/kalender/mein?ansicht=dreitage&datum=2027-01-12');

    await waitFor(() => expect(asked).toContain('?from=2027-01-12&to=2027-01-15'));
    await user.click(screen.getByRole('button', { name: 'Nächste 3 Tage' }));
    await waitFor(() => expect(location()).toContain('datum=2027-01-15'));
  });

  it('lists six weeks from Monday below the desktop', async () => {
    const asked: string[] = [];
    server.use(
      calendarGet(API, ({ request }) => {
        asked.push(new URL(request.url).search);
        return HttpResponse.json(view());
      })
    );
    await mount('/meetings/kalender/mein?ansicht=liste&datum=2027-01-12');

    expect(await screen.findByRole('link', { name: /Vorstandssitzung/ })).toBeVisible();
    expect(asked).toEqual(['?from=2027-01-11&to=2027-02-22']);
  });

  it('keeps the date and the open dialog when the width changes', async () => {
    window.innerWidth = TABLET;
    respond(view());
    const { user } = await mount('/meetings/kalender/mein?ansicht=woche&datum=2027-01-14');
    await user.click(await screen.findByText('Fraktion'));
    await screen.findByRole('dialog', { name: 'Fraktion' });

    await resize(PHONE);

    await waitFor(() => expect(location()).toContain('ansicht=dreitage&datum=2027-01-14'));
    expect(screen.getByRole('dialog', { name: 'Fraktion' })).toBeVisible();

    await resize(1280);
    await waitFor(() => expect(location()).toContain('ansicht=woche&datum=2027-01-14'));
    expect(screen.getByRole('dialog', { name: 'Fraktion' })).toBeVisible();
  });
});

describe('the month of a phone', () => {
  it('keeps its entries when the desktop is narrowed to it', async () => {
    window.innerWidth = 1280;
    respond(view());
    await mount(MONTH);
    await screen.findByRole('button', { name: 'Kalender anlegen' });

    await resize(PHONE);

    expect(await screen.findByRole('link', { name: /Vorstandssitzung/ })).toBeVisible();
    expect(screen.queryByText('Nichts geplant')).not.toBeInTheDocument();
  });

  it('chooses a tapped day without a new appointment and suggests it under „Neu“', async () => {
    respond(view());
    const { user } = await mount(MONTH);
    await screen.findByRole('link', { name: /Vorstandssitzung/ });

    await user.click(day('14\\. Januar 2027, 1 Eintrag'));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(day('14\\. Januar 2027')).toHaveAccessibleName(/ausgewählt/);
    expect(location()).toContain('datum=2027-01-14');

    await user.click(screen.getByRole('button', { name: 'Neu' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Termin' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getAllByDisplayValue('2027-01-14')).not.toHaveLength(0);
  });

  it('does not call a day empty when the calendar could not be loaded', async () => {
    server.use(calendarGet(API, () => new HttpResponse(null, { status: 500 })));
    await mount(MONTH);
    await screen.findByRole('alert');

    expect(day('14\\. Januar 2027')).not.toHaveAccessibleName(/Eintr/);
  });

  it('lists the entries from the chosen day below the grid', async () => {
    respond(view());
    const { user } = await mount(MONTH);

    expect(await screen.findByRole('link', { name: /Aufnahme:\s*Vorstandssitzung/ })).toBeVisible();
    expect(screen.getByRole('button', { name: /Google Kalender:\s*Fraktion/ })).toBeVisible();
    expect(screen.queryByText('Nichts geplant')).not.toBeInTheDocument();

    await user.click(day('13\\. Januar 2027'));
    expect(screen.getByText('Nichts geplant')).toBeVisible();
    expect(screen.queryByRole('link', { name: /Vorstandssitzung/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Google Kalender:\s*Fraktion/ }));
    expect(await screen.findByRole('dialog', { name: 'Fraktion' })).toBeVisible();
  });

  it('does not say „Nichts geplant“ while a source is unreadable', async () => {
    respond(view({ entries: [], unavailable: ['google-calendar'] }));
    await mount(MONTH);

    expect(await screen.findByRole('alert')).toBeVisible();
    expect(screen.queryByText('Nichts geplant')).not.toBeInTheDocument();
  });

  it('does not say „Nichts geplant“ while it loads', async () => {
    server.use(calendarGet(API, () => new Promise<never>(() => {})));
    await mount(MONTH);

    expect(await screen.findByText('Wird geladen …')).toBeVisible();
    expect(screen.queryByText('Nichts geplant')).not.toBeInTheDocument();
  });

  it('stays when the project of an address by id becomes known after its entries', async () => {
    let answerProjects = () => {};
    const isAsked = new Promise<void>((resolve) => (answerProjects = resolve));
    server.use(
      http.get(PROJECTS_API, async () => {
        await isAsked;
        return HttpResponse.json({ success: true, groups: [project('klimaschutz')] });
      }),
      calendarGet(projectApi('id-klimaschutz'), () => HttpResponse.json(projectView(ENTRIES)))
    );
    await mount('/meetings/kalender/id-klimaschutz?ansicht=monat&datum=2027-01-12');
    await screen.findByRole('link', { name: /Vorstandssitzung/ });

    // Its calendars get other ids now, so FullCalendar drops the sources of the listed entries.
    answerProjects();

    await screen.findByRole('heading', { level: 1, name: 'klimaschutz, Januar 2027' });
    expect(await screen.findByRole('link', { name: /Vorstandssitzung/ })).toBeVisible();
  });

  it('drops only the entries of a calendar that is unticked', async () => {
    respond(view());
    const { user } = await mount(MONTH);
    await screen.findByRole('link', { name: /Vorstandssitzung/ });

    await user.click(screen.getByRole('button', { name: 'Kalender auswählen' }));
    await user.click(await screen.findByRole('checkbox', { name: 'Google' }));
    await user.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByText('Fraktion')).not.toBeInTheDocument());
    expect(await screen.findByRole('link', { name: /Vorstandssitzung/ })).toBeVisible();
  });

  it('has no accessibility violations', async () => {
    respond(view());
    const { container } = await mount(MONTH);
    await screen.findByRole('link', { name: /Vorstandssitzung/ });

    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('the header below the desktop', () => {
  it('says the project of the page', async () => {
    respond(view({ entries: [] }));
    await mount(MONTH);
    expect(
      screen.getByRole('heading', { level: 1, name: 'Mein Kalender, Januar 2027' })
    ).toBeInTheDocument();
  });

  it('names the project under the title of its calendar', async () => {
    server.use(
      projectsAre(project('klimaschutz')),
      calendarGet(projectApi('klimaschutz-Ab3xK9'), () => HttpResponse.json(projectView()))
    );
    await mount('/meetings/kalender/klimaschutz-Ab3xK9?ansicht=monat&datum=2027-01-12');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'klimaschutz, Januar 2027' })
    ).toBeInTheDocument();
    expect(screen.getByText('Testphase · klimaschutz')).toBeInTheDocument();
  });

  it('keeps the focus in the selection after a calendar is deleted from it', async () => {
    let calendars = [{ id: 'own-1', name: 'Partei', color: 'pink' as const }];
    respond(view({ entries: [] }));
    server.use(
      http.get(OWN_CALENDARS_API, () => HttpResponse.json({ calendars })),
      http.delete(`${OWN_CALENDARS_API}/:id`, () => {
        calendars = [];
        return HttpResponse.json({ deleted: true });
      })
    );
    const { user } = await mount(MONTH);
    await user.click(screen.getByRole('button', { name: 'Kalender auswählen' }));
    await user.click(await screen.findByRole('button', { name: 'Aktionen für Partei' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Löschen' }));
    const question = await screen.findByRole('alertdialog');
    await user.click(within(question).getByRole('button', { name: 'Löschen' }));

    await waitFor(() =>
      expect(screen.queryByRole('checkbox', { name: 'Partei' })).not.toBeInTheDocument()
    );
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Kalender anlegen' })).toHaveFocus()
    );
  });

  it('chooses a month from the title', async () => {
    respond(view({ entries: [] }));
    const { user } = await mount(MONTH);

    await user.click(screen.getByRole('button', { name: /Januar 2027/, expanded: false }));
    await user.click(await screen.findByRole('button', { name: 'März 2027' }));

    await waitFor(() => expect(location()).toContain('datum=2027-03-01'));
  });

  it('keeps the open selection free of violations', async () => {
    respond(view());
    const { user } = await mount(MONTH);
    await screen.findByRole('link', { name: /Vorstandssitzung/ });

    await user.click(screen.getByRole('button', { name: 'Kalender auswählen' }));

    expect(
      await axe(await screen.findByRole('dialog', { name: 'Kalenderauswahl' }))
    ).toHaveNoViolations();
  });
});
