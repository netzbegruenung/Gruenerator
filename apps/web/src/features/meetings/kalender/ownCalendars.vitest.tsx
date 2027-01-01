import {
  type CalendarEntry,
  type CalendarView,
  type OwnCalendar,
  ownCalendarCreateSchema,
  ownCalendarUpdateSchema,
} from '@gruenerator/contracts';
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { act, fireEvent, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { server } from '../../../test/msw-server';
import { axe, renderWithProviders, screen, type userEvent } from '../../../test-utils';

import CalendarPage from './CalendarPage';
import { useCalendarStore } from './calendarStore';
import { OWN_CALENDARS_API, calendarGet, projectsAre, signInAsAdmin } from './testProjects';

vi.mock('../../../components/common/LoginRequired/withAuthRequired', () => ({
  default: (Component: unknown) => Component,
}));

const API = 'http://localhost/api/calendar';
const ROUTE = '/meetings/kalender/mein?ansicht=liste&datum=2027-01-12';
const PARTY = '11111111-1111-4111-8111-111111111111';

const entry = (title: string, calendarId: string | null): CalendarEntry => ({
  id: `event:${title}`,
  source: 'event',
  title,
  allDay: false,
  start: '2027-01-12T17:00:00.000Z',
  end: '2027-01-12T18:00:00.000Z',
  path: '/meetings/kalender/mein?termin=x',
  calendarId,
  editable: true,
});

let calendars: OwnCalendar[] = [];
let entries: CalendarEntry[] = [];
const sent: unknown[] = [];

const refusal = (error: string, status: number) => HttpResponse.json({ error }, { status });

const calendarsApi = [
  http.get(OWN_CALENDARS_API, () => HttpResponse.json({ calendars })),
  http.post(OWN_CALENDARS_API, async ({ request }) => {
    const body = ownCalendarCreateSchema.safeParse(await request.json());
    if (!body.success) return refusal(body.error.issues[0]!.message, 400);
    sent.push(body.data);
    const created = { id: 'neu', ...body.data };
    calendars = [...calendars, created];
    return HttpResponse.json(created, { status: 201 });
  }),
  http.patch(`${OWN_CALENDARS_API}/:id`, async ({ request, params }) => {
    const body = ownCalendarUpdateSchema.safeParse(await request.json());
    if (!body.success) return refusal(body.error.issues[0]!.message, 400);
    sent.push(body.data);
    calendars = calendars.map((c) => (c.id === params.id ? { ...c, ...body.data } : c));
    return HttpResponse.json(calendars.find((c) => c.id === params.id));
  }),
  http.delete(`${OWN_CALENDARS_API}/:id`, ({ params }) => {
    calendars = calendars.filter((c) => c.id !== params.id);
    entries = entries.map((e) => (e.calendarId === params.id ? { ...e, calendarId: null } : e));
    return HttpResponse.json({ deleted: true });
  }),
];

const view = (): CalendarView => ({
  entries,
  unavailable: [],
  connected: [],
  subscriptions: [],
});

type UserEvent = ReturnType<typeof userEvent.setup>;

/** With the own calendars in the sidebar; they load apart from the entries. */
async function mount(listed = calendars) {
  const rendered = renderWithProviders(<CalendarPage />, { route: ROUTE });
  await act(async () => {});
  await screen.findByRole('checkbox', { name: 'Termine' });
  for (const { name } of listed) await screen.findByRole('checkbox', { name });
  return rendered;
}

const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)));
const box = (name: string) => screen.getByRole('checkbox', { name, hidden: true });
const colorOf = (name: string) =>
  /--calendar-([a-z]+)\)/.exec(box(name).style.getPropertyValue('--calendar'))?.[1];
const action = async (user: UserEvent, calendar: string, item: string) => {
  await user.click(screen.getByRole('button', { name: `Aktionen für ${calendar}` }));
  await user.click(await screen.findByRole('menuitem', { name: item }));
};

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});

beforeEach(() => {
  signInAsAdmin();
  useCalendarStore.setState({ hidden: [], projects: [], chosen: {}, colors: {}, holding: [] });
  localStorage.clear();
  window.innerWidth = 1280;
  calendars = [{ id: PARTY, name: 'Partei', color: 'pink' }];
  entries = [entry('Stammtisch', PARTY), entry('Zahnarzt', null)];
  sent.length = 0;
  server.use(
    projectsAre(),
    calendarGet(API, () => HttpResponse.json(view())),
    ...calendarsApi
  );
});

describe('own calendars', () => {
  it('are calendars of the sidebar with name, tick and colour', async () => {
    const { user, container } = await mount();
    await screen.findByTitle(/Stammtisch/);

    // The surface draws a moment after the sidebar.
    await waitFor(() =>
      expect(screen.getByTitle(/Stammtisch/)).toHaveTextContent('Kalender Partei')
    );
    expect(colorOf('Partei')).toBe('pink');
    expect(await axe(container)).toHaveNoViolations();

    await user.click(box('Partei'));
    await waitFor(() => expect(screen.queryByTitle(/Stammtisch/)).not.toBeInTheDocument());
    expect(screen.getByTitle('Zahnarzt')).toBeVisible();

    await user.click(box('Partei'));
    await user.click(box('Termine'));
    await waitFor(() => expect(screen.queryByTitle('Zahnarzt')).not.toBeInTheDocument());
    expect(screen.getByTitle(/Stammtisch/)).toBeVisible();
  });

  it('shows an appointment of a calendar it does not know yet, and asks for the list', async () => {
    let asked = 0;
    server.use(
      http.get(OWN_CALENDARS_API, () => {
        asked += 1;
        // Added on another device after the first list was read.
        return HttpResponse.json({ calendars: asked > 1 ? calendars : [] });
      })
    );
    await mount([]);

    expect(await screen.findByRole('checkbox', { name: 'Partei' })).toBeChecked();
    expect(await screen.findByTitle(/Stammtisch · Partei/)).toBeVisible();
    expect(screen.getAllByTitle(/Stammtisch/)).toHaveLength(1);
  });

  it('keeps it under „Termine“ while the list still does not have it', async () => {
    server.use(http.get(OWN_CALENDARS_API, () => HttpResponse.json({ calendars: [] })));
    await mount([]);

    expect(await screen.findByTitle('Stammtisch')).toBeVisible();
  });

  it('does not call the range empty while their list cannot be read', async () => {
    entries = [];
    server.use(http.get(OWN_CALENDARS_API, () => refusal('kaputt', 500)));
    await mount([]);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Deine eigenen Kalender konnten nicht geladen werden. Ihre Termine fehlen hier.'
    );
    await settle();
    expect(screen.queryByText('Keine Termine in diesem Zeitraum')).not.toBeInTheDocument();
  });

  it.each(['the sidebar', '„Neu“'])('are added from %s, with name and colour', async (from) => {
    const { user } = await mount();
    if (from === 'the sidebar') {
      await user.click(screen.getByRole('button', { name: 'Kalender anlegen' }));
    } else {
      await user.click(screen.getByRole('button', { name: 'Neu' }));
      await user.click(await screen.findByRole('menuitem', { name: 'Kalender anlegen' }));
    }
    const dialog = await screen.findByRole('dialog', { name: 'Kalender anlegen' });
    // The eight colours the server knows, none of them automatic.
    expect(within(dialog).getAllByRole('radio')).toHaveLength(8);
    expect(await axe(dialog)).toHaveNoViolations();

    await user.type(within(dialog).getByRole('textbox', { name: 'Name' }), 'Verein');
    await user.click(within(dialog).getByRole('radio', { name: 'Türkis' }));
    await user.click(within(dialog).getByRole('button', { name: 'Anlegen' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(sent).toEqual([{ name: 'Verein', color: 'teal' }]);
    expect(await screen.findByRole('checkbox', { name: 'Verein' })).toBeChecked();
    expect(colorOf('Verein')).toBe('teal');
  });

  it('keep what was typed when the server refuses, and show its text', async () => {
    server.use(
      http.post(OWN_CALENDARS_API, () => refusal('Du kannst höchstens 20 Kalender anlegen.', 409))
    );
    const { user } = await mount();
    await user.click(screen.getByRole('button', { name: 'Kalender anlegen' }));
    const dialog = await screen.findByRole('dialog', { name: 'Kalender anlegen' });
    await user.type(within(dialog).getByRole('textbox', { name: 'Name' }), 'Verein');

    await settle();
    const beside = document.querySelector('[data-slot="dialog-overlay"]')!;
    fireEvent.pointerDown(beside);
    fireEvent.pointerUp(beside);
    fireEvent.click(beside);
    await user.click(within(dialog).getByRole('button', { name: 'Anlegen' }));

    expect(
      await within(dialog).findByText('Du kannst höchstens 20 Kalender anlegen.')
    ).toBeVisible();
    expect(within(dialog).getByRole('textbox', { name: 'Name' })).toHaveValue('Verein');
  });

  it('are renamed', async () => {
    const { user } = await mount();
    await action(user, 'Partei', 'Umbenennen');
    const dialog = await screen.findByRole('dialog', { name: 'Kalender umbenennen' });
    await user.clear(within(dialog).getByRole('textbox', { name: 'Name' }));
    await user.type(within(dialog).getByRole('textbox', { name: 'Name' }), 'Ortsverband');
    await user.click(within(dialog).getByRole('button', { name: 'Speichern' }));

    expect(await screen.findByRole('checkbox', { name: 'Ortsverband' })).toBeChecked();
    expect(sent).toEqual([{ name: 'Ortsverband' }]);
    expect(await screen.findByTitle(/Stammtisch · Ortsverband/)).toBeVisible();
  });

  it('keep the chosen colour on the server', async () => {
    const { user } = await mount();
    await action(user, 'Partei', 'Farbe ändern');
    const dialog = await screen.findByRole('dialog', { name: 'Farbe ändern' });
    expect(within(dialog).getAllByRole('radio')).toHaveLength(8);
    expect(within(dialog).queryByRole('radio', { name: 'Automatisch' })).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole('radio', { name: 'Grün' }));

    await waitFor(() => expect(sent).toEqual([{ color: 'green' }]));
    await waitFor(() => expect(colorOf('Partei')).toBe('green'));
    expect(useCalendarStore.getState().chosen).toEqual({});
  });

  it('are deleted after a question, and their appointments stay under „Termine“', async () => {
    const { user } = await mount();
    await action(user, 'Partei', 'Löschen');
    const question = await screen.findByRole('alertdialog');
    expect(question).toHaveTextContent('Die Termine darin wandern nach „Termine“.');

    await user.click(within(question).getByRole('button', { name: 'Löschen' }));

    await waitFor(() =>
      expect(screen.queryByRole('checkbox', { name: 'Partei' })).not.toBeInTheDocument()
    );
    expect(await screen.findByTitle('Stammtisch')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Kalender anlegen' })).toHaveFocus();
  });

  it('are offered for an appointment', async () => {
    const { user } = await mount();
    await user.click(screen.getByRole('button', { name: 'Neu' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Termin' }));
    const dialog = await screen.findByRole('dialog', { name: 'Neuer Termin' });

    expect(within(dialog).getByRole('option', { name: 'Partei' })).toBeInTheDocument();
  });
});
