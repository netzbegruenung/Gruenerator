import {
  calendarEventCreateSchema,
  calendarEventUpdateSchema,
  type CalendarEntry,
  type CalendarEvent,
  type CalendarEventCreate,
  type CalendarEventUpdate,
  type CalendarView,
} from '@gruenerator/contracts';
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { toast, Toaster } from '@gruenerator/ui';
import { act, fireEvent, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { type ComponentType } from 'react';
import { Route, Routes, useLocation, useNavigate, type NavigateFunction } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { server } from '../../../test/msw-server';
import { axe, renderWithProviders, screen, type userEvent } from '../../../test-utils';

import CalendarPage from './CalendarPage';
import { useCalendarStore } from './calendarStore';
import { type EventCalendarProps } from './event-calendar';
import {
  calendarGet,
  project,
  projectApi,
  projectsAre,
  projectView,
  ownCalendarsAre,
  signInAsAdmin,
} from './testProjects';

vi.mock('../../../components/common/LoginRequired/withAuthRequired', () => ({
  default: (Component: unknown) => Component,
}));

/** The calendar is the real one; its props are kept, for what jsdom cannot drag or click. */
const calendar: { props: EventCalendarProps | null } = { props: null };
vi.mock('./event-calendar', async (original) => {
  const real = await original<{ EventCalendar: ComponentType<EventCalendarProps> }>();
  return {
    EventCalendar: (props: EventCalendarProps) => {
      'use no memo';
      calendar.props = props;
      return <real.EventCalendar {...props} />;
    },
  };
});

const API = 'http://localhost/api/calendar';
const QUERY = '?ansicht=woche&datum=2027-01-12';
const MINE = `/meetings/kalender/mein${QUERY}`;
const CLIMATE = `/meetings/kalender/klimaschutz-Ab3xK9${QUERY}`;
const GROUP = '11111111-1111-4111-8111-111111111111';
const EVENT = '22222222-2222-4222-8222-222222222222';
const PROJECTS = [project('Klimaschutz', { id: GROUP })];

const entry = (title: string, over: Partial<CalendarEntry> = {}): CalendarEntry => ({
  id: `event:${EVENT}`,
  source: 'event',
  title,
  allDay: false,
  start: '2027-01-12T17:00:00.000Z',
  end: '2027-01-12T18:00:00.000Z',
  path: `/meetings/kalender/mein?termin=${EVENT}`,
  calendarId: null,
  editable: true,
  ...over,
});

const appointment = (over: Record<string, unknown> = {}): CalendarEvent =>
  ({
    id: EVENT,
    title: 'Plakate kleben',
    location: 'Marktplatz',
    description: null,
    place: { kind: 'own', calendarId: null },
    canEdit: true,
    reminder: null,
    allDay: false,
    startsAt: '2027-01-12T17:00:00.000Z',
    endsAt: '2027-01-12T18:00:00.000Z',
    ...over,
  }) as CalendarEvent;

const view = (entries: CalendarEntry[] = []): CalendarView => ({
  entries,
  unavailable: [],
  connected: [],
  subscriptions: [],
});

let entries: CalendarEntry[] = [];
const posted: CalendarEventCreate[] = [];
const patched: CalendarEventUpdate[] = [];
let removed = 0;
let defaultReminder: string | null = '30m';
/** What was set for oneself on an appointment one may not change. */
const reminders: unknown[] = [];

const refusal = (error: string, status: number) => HttpResponse.json({ error }, { status });

const eventApi = (event: CalendarEvent = appointment()) => [
  http.get(`${API}/settings`, () => HttpResponse.json({ defaultReminder })),
  http.put(`${API}/settings`, async ({ request }) => {
    const body = (await request.json()) as { defaultReminder: string | null };
    defaultReminder = body.defaultReminder;
    return HttpResponse.json(body);
  }),
  http.put(`${API}/events/:id/reminder`, async ({ request }) => {
    const { reminder } = (await request.json()) as { reminder: CalendarEvent['reminder'] };
    reminders.push(reminder);
    return HttpResponse.json({ ...event, reminder });
  }),
  http.get(`${API}/events/:id`, ({ params }) =>
    params.id === event.id ? HttpResponse.json(event) : refusal('Termin nicht gefunden.', 404)
  ),
  http.post(`${API}/events`, async ({ request }) => {
    const body = calendarEventCreateSchema.safeParse(await request.json());
    if (!body.success) return refusal(body.error.issues[0]!.message, 400);
    posted.push(body.data);
    entries = [entry(body.data.title)];
    return HttpResponse.json(event, { status: 201 });
  }),
  http.patch(`${API}/events/:id`, async ({ request }) => {
    const body = calendarEventUpdateSchema.safeParse(await request.json());
    if (!body.success) return refusal(body.error.issues[0]!.message, 400);
    patched.push(body.data);
    if (body.data.title) entries = [entry(body.data.title)];
    return HttpResponse.json(event);
  }),
  http.delete(`${API}/events/:id`, () => {
    removed += 1;
    entries = [];
    return HttpResponse.json({ trashed: true });
  }),
];

/** For what only the address can do, like a link from elsewhere. */
let goTo: NavigateFunction;
function Location() {
  goTo = useNavigate();
  const { pathname, search } = useLocation();
  return <output data-testid="location">{pathname + search}</output>;
}
const location = () => screen.getByTestId('location').textContent!;

async function mount(route = MINE) {
  const rendered = renderWithProviders(
    <>
      <Location />
      <Toaster />
      <Routes>
        <Route path="/meetings/kalender/mein" element={<CalendarPage />} />
        <Route path="/meetings/kalender/:projekt" element={<CalendarPage />} />
      </Routes>
    </>,
    { route }
  );
  await act(async () => {});
  await screen.findByRole('checkbox', { name: 'Termine', hidden: true });
  return rendered;
}

type UserEvent = ReturnType<typeof userEvent.setup>;
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)));
const api = () => calendar.props!.controller!.view!.calendar;

const newAppointment = async (user: UserEvent) => {
  await user.click(screen.getByRole('button', { name: 'Neu' }));
  await user.click(await screen.findByRole('menuitem', { name: 'Termin' }));
  return screen.findByRole('dialog', { name: 'Neuer Termin' });
};
const openEntry = async (user: UserEvent, title: string | RegExp) => {
  await user.click(await screen.findByTitle(title));
  return screen.findByRole('dialog', { name: 'Termin bearbeiten' });
};
/** Looks anew each time: the calendar's answer replaces the element a change has just put there. */
const seesEntry = (title: string | RegExp) =>
  waitFor(() => expect(screen.getByTitle(title)).toBeVisible());
const field = (dialog: HTMLElement, label: string) =>
  within(dialog).getByLabelText(label, { exact: true });
/** A typed time counts once the field is left. */
const type = (dialog: HTMLElement, label: string, value: string) => {
  fireEvent.change(field(dialog, label), { target: { value } });
  fireEvent.blur(field(dialog, label));
};
const clickBeside = async () => {
  await settle();
  const beside = document.querySelector('[data-slot="dialog-overlay"]')!;
  fireEvent.pointerDown(beside);
  fireEvent.pointerUp(beside);
  fireEvent.click(beside);
  await settle();
};

beforeAll(() => {
  // jsdom has none; a toast takes the pointer to be swiped away.
  Element.prototype.setPointerCapture ??= () => {};
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});

beforeEach(() => {
  signInAsAdmin();
  server.use(ownCalendarsAre());
  useCalendarStore.setState({ hidden: [], projects: [], chosen: {}, colors: {}, holding: [] });
  localStorage.clear();
  window.innerWidth = 1280;
  entries = [];
  removed = 0;
  posted.length = 0;
  patched.length = 0;
  server.use(
    projectsAre(...PROJECTS),
    calendarGet(API, () => {
      return HttpResponse.json(view(entries));
    }),
    calendarGet(projectApi(GROUP), () => HttpResponse.json(projectView(entries))),
    calendarGet(projectApi('klimaschutz-Ab3xK9'), () => HttpResponse.json(projectView(entries))),
    ...eventApi()
  );
});

afterEach(() => toast.dismiss());

describe('a new appointment', () => {
  it('is entered from „Neu“ and shows at once', async () => {
    const { user } = await mount();
    const dialog = await newAppointment(user);
    expect(field(dialog, 'Titel')).toHaveFocus();
    expect(field(dialog, 'Beginn')).toHaveValue('2027-01-12');

    await user.type(field(dialog, 'Titel'), 'Infostand');
    type(dialog, 'Beginn, Uhrzeit', '10:00');
    type(dialog, 'Ende, Uhrzeit', '11:30');
    await user.type(field(dialog, 'Ort'), 'Markt');
    await user.click(within(dialog).getByRole('button', { name: 'Speichern' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(posted).toEqual([
      {
        title: 'Infostand',
        location: 'Markt',
        description: null,
        place: { kind: 'own', calendarId: null },
        when: { allDay: false, startsAt: '2027-01-12T10:00', endsAt: '2027-01-12T11:30' },
      },
    ]);
    await seesEntry('Infostand');
    expect(screen.getByRole('button', { name: 'Neu' })).toHaveFocus();
  });

  /** Holds the answer to the next write back until released. */
  const holdWrite = (method: 'post' | 'patch') => {
    let release = () => {};
    const released = new Promise<void>((resolve) => (release = resolve));
    server.use(
      http[method](`${API}/events${method === 'post' ? '' : '/:id'}`, async () => {
        await released;
        entries = [entry('Infostand')];
        return HttpResponse.json(appointment({ title: 'Infostand' }), {
          status: method === 'post' ? 201 : 200,
        });
      })
    );
    return release;
  };

  it('leaves the focus on „Neu“ when the dialog is closed before the answer', async () => {
    const { user } = await mount();
    const dialog = await newAppointment(user);
    await user.type(field(dialog, 'Titel'), 'Infostand');
    const release = holdWrite('post');
    await user.click(within(dialog).getByRole('button', { name: 'Speichern' }));
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    release();

    await seesEntry('Infostand');
    expect(screen.getByRole('button', { name: 'Neu' })).toHaveFocus();
  });

  it('does not lose the focus with the entry that a late answer replaces', async () => {
    entries = [entry('Plakate kleben')];
    const { user } = await mount();
    const dialog = await openEntry(user, 'Plakate kleben');
    await user.type(field(dialog, 'Titel'), '!');
    const release = holdWrite('patch');
    await user.click(within(dialog).getByRole('button', { name: 'Speichern' }));
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    release();

    await seesEntry('Infostand');
    await settle();
    expect(screen.getByRole('button', { name: 'Neu' })).toHaveFocus();
  });

  it('keeps its length when the start moves, and tells an end before the start', async () => {
    const { user } = await mount();
    const dialog = await newAppointment(user);
    await user.type(field(dialog, 'Titel'), 'Infostand');
    type(dialog, 'Beginn, Uhrzeit', '10:00');
    type(dialog, 'Ende, Uhrzeit', '12:00');

    type(dialog, 'Beginn, Uhrzeit', '23:00');
    expect(field(dialog, 'Ende')).toHaveValue('2027-01-13');
    expect(field(dialog, 'Ende, Uhrzeit')).toHaveValue('01:00');
    // An input is empty while it is typed into.
    type(dialog, 'Beginn', '');
    type(dialog, 'Beginn', '2027-02-01');
    expect(field(dialog, 'Ende')).toHaveValue('2027-02-02');

    type(dialog, 'Ende', '2027-01-01');
    expect(field(dialog, 'Ende')).toHaveAccessibleDescription('Das Ende liegt vor dem Beginn.');
    expect(within(dialog).getByRole('button', { name: 'Speichern' })).toBeDisabled();
  });

  it('closes the list of times on Escape, not the dialog', async () => {
    const { user } = await mount();
    const dialog = await newAppointment(user);
    await user.click(field(dialog, 'Beginn, Uhrzeit'));
    const list = await screen.findByRole('listbox');
    // Not swallowed by the dialog's scroll lock.
    expect(fireEvent.wheel(list, { deltaY: 100 })).toBe(true);

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
    expect(dialog).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('can last whole days, in a project everyone in it sees', async () => {
    const { user } = await mount();
    const dialog = await newAppointment(user);
    await user.type(field(dialog, 'Titel'), 'Klausur');
    await user.click(field(dialog, 'Ganztägig'));
    expect(within(dialog).queryByLabelText('Beginn, Uhrzeit')).not.toBeInTheDocument();
    type(dialog, 'Ende', '2027-01-14');
    await user.selectOptions(field(dialog, 'Kalender'), 'Klimaschutz');
    expect(within(dialog).getByText('Alle im Projekt sehen den Termin.')).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Speichern' }));

    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toMatchObject({
      place: { kind: 'project', groupId: GROUP },
      when: { allDay: true, firstDay: '2027-01-12', lastDay: '2027-01-14' },
    });
  });

  it('is the only thing „Neu“ adds on a project’s calendar, with the project chosen', async () => {
    const { user } = await mount(CLIMATE);
    await user.click(await screen.findByRole('button', { name: 'Neu' }));

    const dialog = await screen.findByRole('dialog', { name: 'Neuer Termin' });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(field(dialog, 'Kalender')).toHaveValue(`project:${GROUP}`);
  });

  it('takes the time of a selection in the calendar', async () => {
    await mount();

    await act(async () => api().select('2027-01-13T14:00:00', '2027-01-13T16:30:00'));

    const dialog = await screen.findByRole('dialog', { name: 'Neuer Termin' });
    expect(field(dialog, 'Beginn')).toHaveValue('2027-01-13');
    expect(field(dialog, 'Beginn, Uhrzeit')).toHaveValue('14:00');
    expect(field(dialog, 'Ende, Uhrzeit')).toHaveValue('16:30');
  });

  it('takes the days of a selection of whole days', async () => {
    await mount();

    await act(async () => api().select({ start: '2027-01-13', end: '2027-01-15', allDay: true }));

    const dialog = await screen.findByRole('dialog', { name: 'Neuer Termin' });
    expect(field(dialog, 'Ganztägig')).toBeChecked();
    expect(field(dialog, 'Beginn')).toHaveValue('2027-01-13');
    expect(field(dialog, 'Ende')).toHaveValue('2027-01-14');
  });

  it('takes the time a finger tapped, for an hour', async () => {
    await mount();

    await act(async () =>
      calendar.props!.dateClick!({ dateStr: '2027-01-13T09:30:00+01:00', allDay: false } as never)
    );

    const dialog = await screen.findByRole('dialog', { name: 'Neuer Termin' });
    expect(field(dialog, 'Beginn, Uhrzeit')).toHaveValue('09:30');
    expect(field(dialog, 'Ende, Uhrzeit')).toHaveValue('10:30');
  });

  it('is not lost by a click beside the dialog, and Escape closes it', async () => {
    const { user } = await mount();
    await newAppointment(user);
    await clickBeside();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    const dialog = await newAppointment(user);
    await user.type(field(dialog, 'Titel'), 'Infostand');
    await clickBeside();
    expect(screen.getByRole('dialog')).toBeVisible();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('tells a refusal, also once the dialog is closed', async () => {
    const told = vi.spyOn(toast, 'error');
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    server.use(
      http.post(`${API}/events`, async () => {
        await gate;
        return refusal('Kalender nicht gefunden.', 404);
      })
    );
    const { user } = await mount();
    const dialog = await newAppointment(user);
    await user.type(field(dialog, 'Titel'), 'Infostand');
    await user.click(within(dialog).getByRole('button', { name: 'Speichern' }));
    await user.click(within(dialog).getByRole('button', { name: 'Schließen' }));

    release();

    await waitFor(() => expect(told).toHaveBeenCalledWith('Kalender nicht gefunden.'));
    told.mockRestore();
  });

  it('has no accessibility violations', async () => {
    const { user } = await mount();
    const dialog = await newAppointment(user);

    expect(await axe(dialog)).toHaveNoViolations();
  });
});

describe('an appointment', () => {
  beforeEach(() => {
    entries = [entry('Plakate kleben')];
  });

  it('opens from the calendar, and saves only what was changed', async () => {
    const { user } = await mount();
    const dialog = await openEntry(user, 'Plakate kleben');
    expect(location()).toContain(`termin=${EVENT}`);
    expect(field(dialog, 'Beginn, Uhrzeit')).toHaveValue('18:00');
    expect(field(dialog, 'Ort')).toHaveValue('Marktplatz');
    expect(await axe(dialog)).toHaveNoViolations();

    await user.clear(field(dialog, 'Titel'));
    await user.type(field(dialog, 'Titel'), 'Plakate abhängen');
    await clickBeside();
    await user.click(within(dialog).getByRole('button', { name: 'Speichern' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(patched).toEqual([{ title: 'Plakate abhängen' }]);
    expect(location()).not.toContain('termin=');
    await seesEntry('Plakate abhängen');
  });

  it('asks nothing of the server when nothing changed', async () => {
    const { user } = await mount();
    const dialog = await openEntry(user, 'Plakate kleben');

    await user.click(within(dialog).getByRole('button', { name: 'Speichern' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(patched).toEqual([]);
  });

  it('gives the focus back to its entry', async () => {
    const { user } = await mount();
    await openEntry(user, 'Plakate kleben');

    await user.keyboard('{Escape}');

    await waitFor(() => expect(screen.getByTitle('Plakate kleben').closest('a')).toHaveFocus());
    expect(location()).not.toContain('termin=');
  });

  it('is deleted, and „Rückgängig“ brings it back', async () => {
    server.use(
      http.post('http://localhost/api/trash/calendar_event/:id/restore', () => {
        entries = [entry('Plakate kleben')];
        return HttpResponse.json({ success: true });
      })
    );
    const { user } = await mount();
    const dialog = await openEntry(user, 'Plakate kleben');

    await user.click(within(dialog).getByRole('button', { name: 'Löschen' }));

    await waitFor(() => expect(screen.queryByTitle('Plakate kleben')).not.toBeInTheDocument());
    expect(removed).toBe(1);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await user.click(await screen.findByRole('button', { name: 'Rückgängig' }));
    await seesEntry('Plakate kleben');
  });

  it('is only shown to who may not change it', async () => {
    server.use(
      ...eventApi(appointment({ canEdit: false, place: { kind: 'project', groupId: GROUP } }))
    );
    const { user } = await mount();
    await user.click(await screen.findByTitle('Plakate kleben'));

    const dialog = await screen.findByRole('dialog', { name: 'Plakate kleben' });
    expect(within(dialog).getByText(/12\. Januar 2027.*18:00.*19:00/)).toBeVisible();
    expect(within(dialog).getByText('Klimaschutz')).toBeVisible();
    expect(within(dialog).getByText('Marktplatz')).toBeVisible();
    expect(within(dialog).queryByRole('textbox')).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Löschen' })).not.toBeInTheDocument();
    expect(await axe(dialog)).toHaveNoViolations();
  });

  it('opens by its address, and the address keeps it through the first view', async () => {
    const { user } = await mount(`${MINE}&termin=${EVENT}`);

    const dialog = await screen.findByRole('dialog', { name: 'Termin bearbeiten' });
    await settle();
    expect(location()).toContain(`termin=${EVENT}`);

    await user.click(within(dialog).getByRole('button', { name: 'Schließen' }));
    expect(location()).toBe(`/meetings/kalender/mein${QUERY}`);
  });

  it('that is gone says so', async () => {
    await mount(`${MINE}&termin=33333333-3333-4333-8333-333333333333`);

    expect(
      await screen.findByText('Diesen Termin gibt es nicht, oder du darfst ihn nicht sehen.')
    ).toBeVisible();
  });

  it('of a project stands once with the project ticked', async () => {
    useCalendarStore.setState({ projects: [GROUP] });
    await mount();
    await screen.findByTitle('Plakate kleben');
    await settle();

    expect(screen.getAllByTitle('Plakate kleben')).toHaveLength(1);
  });

  it('is asked for again in every ticked calendar after a change', async () => {
    useCalendarStore.setState({ projects: [GROUP], hidden: ['event'] });
    const { user } = await mount();
    const dialog = await openEntry(user, /Plakate kleben/);

    await user.type(field(dialog, 'Titel'), ' morgen');
    await user.click(within(dialog).getByRole('button', { name: 'Speichern' }));

    await seesEntry(/Plakate kleben morgen/);
  });
});

describe('the reminder', () => {
  beforeEach(() => {
    defaultReminder = '30m';
    reminders.length = 0;
    entries = [entry('Plakate kleben')];
  });
  const options = (dialog: HTMLElement) =>
    within(field(dialog, 'Erinnerung'))
      .getAllByRole('option')
      .map(({ textContent }) => textContent);

  it('starts with my default, which the server enters', async () => {
    const { user } = await mount();
    const dialog = await newAppointment(user);
    await waitFor(() => expect(field(dialog, 'Erinnerung')).toHaveValue('30m'));
    type(dialog, 'Titel', 'Vorstand');
    await user.click(within(dialog).getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).not.toHaveProperty('reminder');
  });

  it('is sent as it was chosen, and is off in a project until then', async () => {
    const { user } = await mount();
    const dialog = await newAppointment(user);
    type(dialog, 'Titel', 'Vorstand');
    await user.selectOptions(field(dialog, 'Kalender'), 'Klimaschutz');
    expect(field(dialog, 'Erinnerung')).toHaveDisplayValue('Keine');
    await user.selectOptions(field(dialog, 'Erinnerung'), '1 Stunde vorher');
    await user.click(within(dialog).getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(posted[0]).toMatchObject({ reminder: '1h' }));
  });

  it('of a whole day is the evening before, or none', async () => {
    const { user } = await mount();
    const dialog = await newAppointment(user);
    await waitFor(() => expect(field(dialog, 'Erinnerung')).toHaveValue('30m'));
    await user.click(within(dialog).getByRole('checkbox', { name: 'Ganztägig' }));
    expect(options(dialog)).toEqual(['Keine', 'Am Vortag um 18 Uhr']);
    expect(field(dialog, 'Erinnerung')).toHaveDisplayValue('Am Vortag um 18 Uhr');
  });

  it('of an entered one is changed with it', async () => {
    const { user } = await mount();
    const dialog = await openEntry(user, 'Plakate kleben');
    await user.selectOptions(field(dialog, 'Erinnerung'), '10 Minuten vorher');
    await user.click(within(dialog).getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(patched).toEqual([{ reminder: '10m' }]));
  });

  it('can be set at once by who may only read', async () => {
    server.use(...eventApi(appointment({ canEdit: false })));
    const { user } = await mount();
    await user.click(await screen.findByTitle('Plakate kleben'));
    const dialog = await screen.findByRole('dialog', { name: 'Plakate kleben' });
    await user.selectOptions(field(dialog, 'Erinnerung'), '1 Tag vorher');
    await waitFor(() => expect(reminders).toEqual(['1d']));
    await waitFor(() => expect(field(dialog, 'Erinnerung')).toHaveValue('1d'));
    expect(await axe(dialog)).toHaveNoViolations();
  });

  it('has its default behind the three dots', async () => {
    const { user } = await mount();
    await user.click(screen.getByRole('button', { name: 'Weitere Kalenderfunktionen' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Erinnerungen' }));
    const dialog = await screen.findByRole('dialog', { name: 'Erinnerungen' });
    const select = await within(dialog).findByLabelText('Neue eigene Termine');
    expect(select).toHaveValue('30m');
    expect(await axe(dialog)).toHaveNoViolations();
    await user.selectOptions(select, 'Keine');
    await user.click(within(dialog).getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(defaultReminder).toBeNull());

    const next = await newAppointment(user);
    // The tests keep nothing in the cache, so it is loaded again.
    await waitFor(() => expect(field(next, 'Erinnerung')).toHaveDisplayValue('Keine'));
  });
});

describe('moving an appointment', () => {
  beforeEach(() => {
    entries = [entry('Plakate kleben')];
  });

  const shown = async () => {
    await screen.findByTitle('Plakate kleben');
    return api().getEventById(`event:${EVENT}`)!;
  };
  /** What FullCalendar does once an event was dragged or resized there. */
  const move = async (
    how: 'eventDrop' | 'eventResize',
    start: string,
    end: string | null,
    allDay = false
  ) => {
    const event = await shown();
    const revert = vi.fn();
    await act(async () => {
      event.setDates(start, end, { allDay });
      (calendar.props![how] as (info: unknown) => void)({
        event,
        revert,
        ...(how === 'eventResize' && { endDelta: {} }),
      });
    });
    return revert;
  };

  it('is possible only for appointments one may change', async () => {
    entries = [
      entry('Plakate kleben'),
      entry('Fremd', { id: 'event:fremd', editable: false }),
      entry('Terminumfrage', { id: 'poll:klausur', source: 'poll', path: '/termine/token' }),
    ];
    await mount();
    await screen.findByTitle('Plakate kleben');

    expect(api().getEventById(`event:${EVENT}`)!.startEditable).toBe(true);
    expect(api().getEventById('event:fremd')!.startEditable).not.toBe(true);
    expect(api().getEventById('poll:klausur')!.startEditable).not.toBe(true);
  });

  it.each(['eventDrop', 'eventResize'] as const)(
    'saves the new times and nothing else (%s)',
    async (how) => {
      await mount();

      const revert = await move(how, '2027-01-13T09:00:00', '2027-01-13T11:00:00');

      await waitFor(() => expect(patched).toHaveLength(1));
      expect(patched[0]).toEqual({
        when: { allDay: false, startsAt: '2027-01-13T09:00', endsAt: '2027-01-13T11:00' },
      });
      expect(revert).not.toHaveBeenCalled();
    }
  );

  it('saves whole days, and a day’s drop without an end', async () => {
    await mount();

    await move('eventDrop', '2027-01-13', null, true);

    await waitFor(() => expect(patched).toHaveLength(1));
    expect(patched[0]).toEqual({
      when: { allDay: true, firstDay: '2027-01-13', lastDay: '2027-01-13' },
    });
  });

  it('goes back and says why when it is refused', async () => {
    const told = vi.spyOn(toast, 'error');
    server.use(
      http.patch(`${API}/events/:id`, () =>
        refusal('Du darfst diesen Termin nicht ändern oder löschen.', 403)
      )
    );
    await mount();

    const revert = await move('eventDrop', '2027-01-13T09:00:00', '2027-01-13T10:00:00');

    await waitFor(() => expect(revert).toHaveBeenCalled());
    expect(told).toHaveBeenCalledWith('Du darfst diesen Termin nicht ändern oder löschen.');
    told.mockRestore();
  });

  it('does not save one that is still being saved', async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    server.use(
      http.patch(`${API}/events/:id`, async ({ request }) => {
        patched.push(calendarEventUpdateSchema.parse(await request.json()));
        await gate;
        return HttpResponse.json(appointment());
      })
    );
    await mount();

    await move('eventDrop', '2027-01-13T09:00:00', '2027-01-13T10:00:00');
    const revert = await move('eventDrop', '2027-01-14T09:00:00', '2027-01-14T10:00:00');

    expect(revert).toHaveBeenCalled();
    release();
    await settle();
    expect(patched).toHaveLength(1);
  });
});

describe('what the server confirmed', () => {
  /** From now on the calendar does not answer until the test ends. */
  const holdBack = () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    server.use(
      calendarGet(API, async () => {
        await gate;
        return HttpResponse.json(view(entries));
      })
    );
    return release;
  };
  const saved = (title: string) =>
    appointment({
      title,
      startsAt: '2027-01-12T09:00:00.000Z',
      endsAt: '2027-01-12T10:00:00.000Z',
    });

  it('is there before the calendar has answered: a new one, once', async () => {
    server.use(
      http.post(`${API}/events`, () => {
        entries = [entry('Infostand')];
        return HttpResponse.json(saved('Infostand'), { status: 201 });
      })
    );
    const { user } = await mount();
    const dialog = await newAppointment(user);
    await user.type(field(dialog, 'Titel'), 'Infostand');
    const release = holdBack();
    await user.click(within(dialog).getByRole('button', { name: 'Speichern' }));

    expect(await screen.findByTitle('Infostand')).toBeVisible();
    release();
    await settle();
    expect(screen.getAllByTitle('Infostand')).toHaveLength(1);
  });

  it('is there before the calendar has answered: an edited one', async () => {
    entries = [entry('Plakate kleben')];
    server.use(
      http.patch(`${API}/events/:id`, () => {
        entries = [entry('Plakate abhängen')];
        return HttpResponse.json(saved('Plakate abhängen'));
      })
    );
    const { user } = await mount();
    const dialog = await openEntry(user, 'Plakate kleben');
    await user.clear(field(dialog, 'Titel'));
    await user.type(field(dialog, 'Titel'), 'Plakate abhängen');
    const release = holdBack();
    await user.click(within(dialog).getByRole('button', { name: 'Speichern' }));

    expect(await screen.findByTitle('Plakate abhängen')).toBeVisible();
    expect(screen.queryByTitle('Plakate kleben')).not.toBeInTheDocument();
    release();
    await settle();
    expect(screen.getAllByTitle('Plakate abhängen')).toHaveLength(1);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Neu' })).toHaveFocus());
  });

  it('is there before the calendar has answered: a deleted one, and it brought back', async () => {
    entries = [entry('Plakate kleben')];
    server.use(
      http.post('http://localhost/api/trash/calendar_event/:id/restore', () => {
        entries = [entry('Plakate kleben')];
        return HttpResponse.json({ success: true });
      })
    );
    const { user } = await mount();
    const dialog = await openEntry(user, 'Plakate kleben');
    const release = holdBack();
    await user.click(within(dialog).getByRole('button', { name: 'Löschen' }));

    await waitFor(() => expect(screen.queryByTitle('Plakate kleben')).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole('button', { name: 'Neu' })).toHaveFocus());

    await user.click(await screen.findByRole('button', { name: 'Rückgängig' }));
    expect(await screen.findByTitle('Plakate kleben')).toBeVisible();
    release();
    await settle();
    expect(screen.getAllByTitle('Plakate kleben')).toHaveLength(1);
  });
});

describe('the selection', () => {
  it('stays while the dialog is open and goes when it closes', async () => {
    const { user } = await mount();
    const unselect = vi.spyOn(api(), 'unselect');
    await act(async () => api().select('2027-01-13T14:00:00', '2027-01-13T15:00:00'));
    await screen.findByRole('dialog', { name: 'Neuer Termin' });
    expect(calendar.props!.unselectAuto).toBe(false);
    unselect.mockClear();

    await user.keyboard('{Escape}');

    await waitFor(() => expect(unselect).toHaveBeenCalled());
  });
});

describe('dragging and resizing', () => {
  const moveWith = async (
    info: Record<string, unknown>,
    dates: [string, string | null],
    allDay = false
  ) => {
    await mount();
    await screen.findByTitle('Plakate kleben');
    const event = api().getEventById(`event:${EVENT}`)!;
    await act(async () => {
      event.setDates(dates[0], dates[1], { allDay });
      (calendar.props!.eventDrop as (info: unknown) => void)({ event, revert: vi.fn(), ...info });
    });
    await waitFor(() => expect(patched).toHaveLength(1));
    return patched[0]!.when;
  };
  const point = () =>
    entry('Plakate kleben', { start: '2027-01-12T17:00:00.000Z', end: '2027-01-12T17:00:00.000Z' });

  it('keeps a point in time a point when moved', async () => {
    entries = [point()];
    expect(await moveWith({}, ['2027-01-13T09:00:00', '2027-01-13T10:00:00'])).toEqual({
      allDay: false,
      startsAt: '2027-01-13T09:00',
      endsAt: '2027-01-13T09:00',
    });
  });

  it('gives a point in time the end it is resized to', async () => {
    entries = [point()];
    expect(
      await moveWith({ endDelta: {} }, ['2027-01-12T18:00:00', '2027-01-12T20:00:00'])
    ).toEqual({ allDay: false, startsAt: '2027-01-12T18:00', endsAt: '2027-01-12T20:00' });
  });

  it('gives an all-day one dragged to a time the default length', async () => {
    entries = [entry('Plakate kleben', { allDay: true, start: '2027-01-12', end: '2027-01-13' })];
    expect(await moveWith({}, ['2027-01-13T09:00:00', null])).toEqual({
      allDay: false,
      startsAt: '2027-01-13T09:00',
      endsAt: '2027-01-13T10:00',
    });
  });

  it('gives a timed one dragged to the all-day row one day', async () => {
    entries = [entry('Plakate kleben')];
    expect(await moveWith({}, ['2027-01-13', null], true)).toEqual({
      allDay: true,
      firstDay: '2027-01-13',
      lastDay: '2027-01-13',
    });
  });
});

describe('where an appointment lies', () => {
  it('names the project of one that stands under „Termine“', async () => {
    entries = [entry('Klausur', { path: `/meetings/kalender/klimaschutz-Ab3xK9?termin=${EVENT}` })];
    await mount();

    expect(await screen.findByTitle('Klausur · Klimaschutz')).toHaveTextContent(
      'Projekt Klimaschutz'
    );
  });

  it('is shown by the calendar when opened by its address', async () => {
    server.use(
      ...eventApi(
        appointment({ startsAt: '2027-03-02T17:00:00.000Z', endsAt: '2027-03-02T18:00:00.000Z' })
      )
    );
    await mount(`${MINE}&termin=${EVENT}`);
    await screen.findByRole('dialog', { name: 'Termin bearbeiten' });

    await waitFor(() => expect(location()).toContain('datum=2027-03-02'));
    expect(location()).toContain(`termin=${EVENT}`);
  });

  const march = appointment({
    startsAt: '2027-03-02T17:00:00.000Z',
    endsAt: '2027-03-02T18:00:00.000Z',
  });
  const closeDialog = async (user: UserEvent) => {
    await user.keyboard('{Escape}');
    await waitFor(() => expect(location()).not.toContain('termin='));
  };
  const followLink = () => act(async () => goTo(`${MINE}&termin=${EVENT}`));

  it('is shown again when its address is opened again after leafing away', async () => {
    server.use(...eventApi(march));
    const { user } = await mount(`${MINE}&termin=${EVENT}`);
    await waitFor(() => expect(location()).toContain('datum=2027-03-02'));
    await closeDialog(user);

    await act(async () => api().gotoDate('2027-01-12'));
    await waitFor(() => expect(location()).toContain('datum=2027-01-12'));
    await followLink();

    await waitFor(() => expect(location()).toContain('datum=2027-03-02'));
  });

  it('is shown when its address is opened after it was once opened by a click', async () => {
    entries = [entry('Plakate kleben')];
    server.use(...eventApi(march));
    const { user } = await mount();
    await openEntry(user, 'Plakate kleben');
    await closeDialog(user);
    await followLink();

    await waitFor(() => expect(location()).toContain('datum=2027-03-02'));
  });

  it('leaves the calendar where it is when opened by a click', async () => {
    entries = [entry('Plakate kleben')];
    server.use(
      ...eventApi(
        appointment({ startsAt: '2027-03-02T17:00:00.000Z', endsAt: '2027-03-02T18:00:00.000Z' })
      )
    );
    const { user } = await mount();
    await openEntry(user, 'Plakate kleben');
    await settle();

    expect(location()).toContain('datum=2027-01-12');
  });

  it('cannot be chosen on a project page without the projects, which is said', async () => {
    server.use(http.get('http://localhost/api/auth/groups', () => refusal('kaputt', 500)));
    renderWithProviders(
      <Routes>
        <Route path="/meetings/kalender/:projekt" element={<CalendarPage />} />
      </Routes>,
      { route: CLIMATE }
    );

    expect(
      await screen.findByText(
        'Deine Projekte konnten nicht geladen werden. Eintragen geht gerade nicht.'
      )
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Nochmal versuchen' })).toBeVisible();
  });
});
