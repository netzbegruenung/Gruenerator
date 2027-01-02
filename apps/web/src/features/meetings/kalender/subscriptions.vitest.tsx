import {
  CALENDAR_MAX_FILE_BYTES,
  calendarSubscriptionCreateSchema,
  calendarSubscriptionRenameSchema,
  type CalendarEntry,
  type CalendarSubscriptionCreate,
  type CalendarView,
} from '@gruenerator/contracts';
import { SCHEDULE_POLL_COPY } from '@gruenerator/contracts';
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { toast } from '@gruenerator/ui';
import { act, waitFor, within, fireEvent } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { Route, Routes } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { server } from '../../../test/msw-server';
import { axe, renderWithProviders, screen, type userEvent } from '../../../test-utils';

import CalendarPage from './CalendarPage';
import { useCalendarStore } from './calendarStore';
import {
  PROJECTS_API,
  calendarGet,
  projectApi,
  projectsAre,
  ownCalendarsAre,
  signInAsAdmin,
} from './testProjects';

vi.mock('../../../components/common/LoginRequired/withAuthRequired', () => ({
  default: (Component: unknown) => Component,
}));

const API = 'http://localhost/api/calendar';
const ROUTE = '/meetings/kalender/mein?ansicht=liste&datum=2027-01-12';

const entry = (title: string, calendarId: string): CalendarEntry => ({
  id: `subscription:${calendarId}:${title}`,
  source: 'subscription',
  title,
  allDay: false,
  start: '2027-01-12T17:00:00.000Z',
  end: '2027-01-12T18:00:00.000Z',
  path: null,
  editable: false,
  calendarId,
});

type Subscription = CalendarView['subscriptions'][number];
const calendar = (name: string, over: Partial<Subscription> = {}): Subscription => ({
  id: `id-${name}`,
  name,
  kind: 'link',
  status: 'ok',
  ...over,
});

const view = (over: Partial<CalendarView> = {}): CalendarView => ({
  entries: [entry('Kreistag', 'id-Kreis'), entry('Heimspiel', 'id-Verein')],
  unavailable: [],
  connected: [],
  subscriptions: [calendar('Kreis'), calendar('Verein', { kind: 'file' })],
  ...over,
});

const respond = (body: CalendarView) => server.use(calendarGet(API, () => HttpResponse.json(body)));

async function mount(route = ROUTE) {
  const rendered = renderWithProviders(<CalendarPage />, { route });
  await act(async () => {});
  return rendered;
}

type UserEvent = ReturnType<typeof userEvent.setup>;

const box = (name: string | RegExp) => screen.getByRole('checkbox', { name });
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
  server.use(projectsAre());
});

describe('subscribed calendars', () => {
  it('are calendars of the sidebar, cut out of one answer, and open as external entries', async () => {
    let calls = 0;
    server.use(
      calendarGet(API, () => {
        calls += 1;
        return HttpResponse.json(view());
      })
    );
    const { user } = await mount();

    expect(await screen.findByText('Kreistag')).toBeVisible();
    expect(screen.getByText('Heimspiel')).toBeVisible();
    expect(screen.queryByRole('link', { name: /Kreistag/ })).not.toBeInTheDocument();

    await user.click(box('Kreis'));
    await waitFor(() => expect(screen.queryByText('Kreistag')).not.toBeInTheDocument());
    expect(screen.getByText('Heimspiel')).toBeVisible();

    await user.click(screen.getByText('Heimspiel'));
    const dialog = await screen.findByRole('dialog', { name: 'Heimspiel' });
    expect(within(dialog).getByText('Abonnierter Kalender')).toBeVisible();
    expect(calls).toBe(1);
  });

  it('keeps the colour of a calendar', async () => {
    respond(view());
    const first = await mount();
    const colour = () => box('Verein').style.getPropertyValue('--calendar');
    await screen.findByText('Kreistag');
    const before = colour();
    expect(before).toMatch(/--calendar-[a-z]+/);
    first.unmount();

    respond(view({ subscriptions: [calendar('Verein')] }));
    await mount();
    await screen.findByText('Heimspiel');
    expect(colour()).toBe(before);
  });

  it('tells the state of a calendar by its name and claims no empty range', async () => {
    respond(
      view({
        entries: [],
        unavailable: ['subscription'],
        subscriptions: [
          calendar('Kreis', { status: 'unavailable' }),
          calendar('Verein', { status: 'incomplete' }),
          calendar('Schule'),
        ],
      })
    );
    await mount();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Kreis ist gerade nicht lesbar.');
    expect(alert).toHaveTextContent(
      'Verein ist gerade nicht vollständig. Einige Termine fehlen vielleicht.'
    );
    expect(alert).not.toHaveTextContent('Ein abonnierter Kalender');
    expect(alert).not.toHaveTextContent('Schule');
    expect(box(/Kreis.*nicht lesbar/)).toBeVisible();
    expect(box(/Verein.*unvollständig/)).toBeVisible();
    await settle();
    expect(screen.queryByText('Keine Termine in diesem Zeitraum')).not.toBeInTheDocument();
  });

  it('says the general sentence when no calendar is named', async () => {
    respond(view({ entries: [], unavailable: ['subscription'], subscriptions: [] }));
    await mount();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Ein abonnierter Kalender ist gerade nicht vollständig lesbar. Einige Termine fehlen vielleicht.'
    );
  });

  it('does not count as hidden while the own calendars are unticked', async () => {
    useCalendarStore.setState({ hidden: ['recording', 'poll', 'card', 'event'] });
    respond(view());
    const { user } = await mount();
    await screen.findByText('Kreistag');
    expect(screen.queryByText('Alle Kalender sind ausgeblendet.')).not.toBeInTheDocument();

    await user.click(box('Kreis'));
    await user.click(box('Verein'));
    expect(await screen.findByText('Alle Kalender sind ausgeblendet.')).toBeVisible();
  });

  it('are listed in the selection on a phone', async () => {
    window.innerWidth = 375;
    respond(view());
    const { user } = await mount();

    await user.click(screen.getByRole('button', { name: 'Kalender auswählen' }));
    const selection = await screen.findByRole('dialog', { name: 'Kalenderauswahl' });
    expect(await within(selection).findByRole('checkbox', { name: 'Kreis' })).toBeChecked();
  });

  it('paints an entry grey until its calendar has a colour', async () => {
    server.use(http.get(PROJECTS_API, () => new Promise<never>(() => {})));
    respond(view());
    await mount();

    const painted = (await screen.findByTitle(/Kreistag/)).closest('[style*="--kalender-"]');
    expect(painted?.getAttribute('style')).toMatch(
      /var\(--kalender-subscription_id-Kreis, var\(--calendar-grey\)\)/
    );
  });

  it('has no accessibility violations', async () => {
    respond(view({ unavailable: ['subscription'] }));
    const { container } = await mount();
    await screen.findByText('Kreistag');

    expect(await axe(container)).toHaveNoViolations();
  });
});

const posted = (answer: (body: CalendarSubscriptionCreate) => Response) =>
  http.post(`${API}/subscriptions`, async ({ request }) => {
    const body = calendarSubscriptionCreateSchema.safeParse(await request.json());
    if (!body.success) {
      return HttpResponse.json({ error: body.error.issues[0]?.message }, { status: 400 });
    }
    return answer(body.data);
  });

const openNew = async (user: UserEvent, item: string) => {
  await user.click(screen.getByRole('button', { name: 'Neu' }));
  await user.click(await screen.findByRole('menuitem', { name: item }));
  return screen.findByRole('dialog', { name: 'Kalender hinzufügen' });
};

const LINK = 'webcal://example.org/geheim.ics';

/** An answer that waits until the test lets it go. */
const held = () => {
  let release = () => {};
  const wait = new Promise<void>((resolve) => (release = resolve));
  return { wait, release: () => release() };
};
/** What a click beside the open dialog does. */
const clickBeside = async () => {
  await settle();
  const beside = document.querySelector('[data-slot="dialog-overlay"]')!;
  fireEvent.pointerDown(beside);
  fireEvent.pointerUp(beside);
  fireEvent.click(beside);
  await settle();
};

describe('adding a calendar', () => {
  it('offers an appointment, a poll and two ways to add a calendar under „Neu“', async () => {
    respond(view());
    const { user } = await mount();

    await user.click(screen.getByRole('button', { name: 'Neu' }));

    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'Termin',
      SCHEDULE_POLL_COPY.name,
      'Kalender anlegen',
      'Kalender abonnieren',
      'Kalender importieren',
    ]);
  });

  it('has no „Kalender hinzufügen“ on the calendar of a project', async () => {
    server.use(
      calendarGet(projectApi('klima-Ab3xK9'), () => HttpResponse.json(view({ subscriptions: [] })))
    );
    renderWithProviders(
      <Routes>
        <Route path="/meetings/kalender/:projekt" element={<CalendarPage />} />
      </Routes>,
      { route: '/meetings/kalender/klima-Ab3xK9?ansicht=liste&datum=2027-01-12' }
    );
    await screen.findByRole('checkbox', { name: 'Aufnahmen' });
    await settle();

    expect(screen.queryByRole('button', { name: 'Kalender hinzufügen' })).not.toBeInTheDocument();
  });

  it('subscribes to a link and shows the calendar at once', async () => {
    let answer = view({ entries: [], subscriptions: [] });
    const bodies: CalendarSubscriptionCreate[] = [];
    server.use(
      calendarGet(API, () => HttpResponse.json(answer)),
      posted((body) => {
        bodies.push(body);
        answer = view();
        return HttpResponse.json(
          { id: 'id-Kreis', name: body.name, kind: body.kind },
          { status: 201 }
        );
      })
    );
    const { user } = await mount();
    const dialog = await openNew(user, 'Kalender abonnieren');
    expect(dialog).toHaveTextContent('bleibt der Kalender von selbst aktuell');
    expect(dialog).toHaveTextContent('verschlüsselt gespeichert und nicht wieder angezeigt');

    await user.type(within(dialog).getByRole('textbox', { name: 'Name' }), 'Kreis');
    await user.type(within(dialog).getByRole('textbox', { name: 'Adresse' }), LINK);
    await user.click(within(dialog).getByRole('button', { name: 'Abonnieren' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(bodies).toEqual([{ kind: 'link', name: 'Kreis', url: LINK }]);
    expect(await screen.findByText('Kreistag')).toBeVisible();
    expect(box('Kreis')).toBeChecked();
    expect(screen.getByRole('button', { name: 'Neu' })).toHaveFocus();
  });

  it.each([
    [400, 'Nur Adressen mit https:// oder webcal://'],
    [409, 'Höchstens 20 Kalender'],
    [429, 'Zu viele Versuche. Bitte versuche es in einer Viertelstunde noch einmal.'],
  ])('says why the server refuses (%i) and keeps what was typed', async (status, error) => {
    respond(view());
    server.use(posted(() => HttpResponse.json({ error }, { status })));
    const { user } = await mount();
    const dialog = await openNew(user, 'Kalender abonnieren');

    await user.type(within(dialog).getByRole('textbox', { name: 'Name' }), 'Kreis');
    await user.type(within(dialog).getByRole('textbox', { name: 'Adresse' }), LINK);
    await user.click(within(dialog).getByRole('button', { name: 'Abonnieren' }));

    expect(await within(dialog).findByText(error)).toBeVisible();
    expect(within(dialog).getByRole('textbox', { name: 'Name' })).toHaveValue('Kreis');
    expect(within(dialog).getByRole('textbox', { name: 'Adresse' })).toHaveValue(LINK);
  });

  it('imports a file and takes its name from it', async () => {
    respond(view());
    const bodies: CalendarSubscriptionCreate[] = [];
    server.use(
      posted((body) => {
        bodies.push(body);
        return HttpResponse.json(
          { id: 'id-Ferien', name: body.name, kind: body.kind },
          { status: 201 }
        );
      })
    );
    const { user } = await mount();
    const dialog = await openNew(user, 'Kalender importieren');
    expect(dialog).toHaveTextContent('Eine Datei aktualisiert sich nicht von selbst.');

    await user.upload(
      within(dialog).getByLabelText('Datei (.ics)'),
      new File(['BEGIN:VCALENDAR'], 'Ferien 2027.ics', { type: 'text/calendar' })
    );
    await waitFor(() =>
      expect(within(dialog).getByRole('textbox', { name: 'Name' })).toHaveValue('Ferien 2027')
    );
    await user.click(within(dialog).getByRole('button', { name: 'Importieren' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(bodies).toEqual([{ kind: 'file', name: 'Ferien 2027', content: 'BEGIN:VCALENDAR' }]);
  });

  it('does not send a file over 2 MB', async () => {
    respond(view());
    const { user } = await mount();
    const dialog = await openNew(user, 'Kalender importieren');

    await user.upload(
      within(dialog).getByLabelText('Datei (.ics)'),
      new File(['x'.repeat(CALENDAR_MAX_FILE_BYTES + 1)], 'gross.ics')
    );

    expect(await within(dialog).findByText('Die Datei ist größer als 2 MB')).toBeVisible();
    expect(within(dialog).getByRole('button', { name: 'Importieren' })).toBeDisabled();
  });

  it('opens the same dialog from the sidebar, without violations', async () => {
    respond(view());
    const { user } = await mount();

    await user.click(screen.getByRole('button', { name: 'Kalender hinzufügen' }));
    const dialog = await screen.findByRole('dialog', { name: 'Kalender hinzufügen' });
    expect(within(dialog).getByRole('radio', { name: 'Per Link abonnieren' })).toBeChecked();
    expect(await axe(dialog)).toHaveNoViolations();

    await user.click(within(dialog).getByRole('radio', { name: 'Datei importieren' }));
    expect(await axe(dialog)).toHaveNoViolations();
  });
});

describe('closing while it saves', () => {
  /** A subscribe request that answers when released. */
  const slowAdd = (status: number, then: () => void = () => {}) => {
    const gate = held();
    server.use(
      http.post(`${API}/subscriptions`, async () => {
        await gate.wait;
        then();
        return status === 201
          ? HttpResponse.json({ id: 'id-Kreis', name: 'Kreis', kind: 'link' }, { status })
          : HttpResponse.json({ error: 'Höchstens 20 Kalender' }, { status });
      })
    );
    return gate;
  };
  const sendAndClose = async (user: UserEvent) => {
    const dialog = await openNew(user, 'Kalender abonnieren');
    await user.type(within(dialog).getByRole('textbox', { name: 'Name' }), 'Kreis');
    await user.type(within(dialog).getByRole('textbox', { name: 'Adresse' }), LINK);
    await user.click(within(dialog).getByRole('button', { name: 'Abonnieren' }));
    await user.click(within(dialog).getByRole('button', { name: 'Schließen' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  };

  it('still shows the added calendar', async () => {
    let answer = view({ entries: [], subscriptions: [] });
    server.use(calendarGet(API, () => HttpResponse.json(answer)));
    const gate = slowAdd(201, () => (answer = view()));
    const { user } = await mount();
    await sendAndClose(user);

    gate.release();

    expect(await screen.findByText('Kreistag')).toBeVisible();
  });

  it('still tells a refusal', async () => {
    const told = vi.spyOn(toast, 'error');
    respond(view());
    const gate = slowAdd(409);
    const { user } = await mount();
    await sendAndClose(user);
    expect(told).not.toHaveBeenCalled();

    gate.release();

    await waitFor(() => expect(told).toHaveBeenCalledWith('Höchstens 20 Kalender'));
    told.mockRestore();
  });

  it('tells a refusal only once, in the dialog, while that is open', async () => {
    const told = vi.spyOn(toast, 'error');
    respond(view());
    const gate = slowAdd(409);
    const { user } = await mount();
    const dialog = await openNew(user, 'Kalender abonnieren');
    await user.type(within(dialog).getByRole('textbox', { name: 'Name' }), 'Kreis');
    await user.type(within(dialog).getByRole('textbox', { name: 'Adresse' }), LINK);
    await user.click(within(dialog).getByRole('button', { name: 'Abonnieren' }));

    gate.release();

    expect(await within(dialog).findByText('Höchstens 20 Kalender')).toBeVisible();
    expect(told).not.toHaveBeenCalled();
    told.mockRestore();
  });

  it('still shows the new name', async () => {
    let answer = view();
    const gate = held();
    server.use(
      calendarGet(API, () => HttpResponse.json(answer)),
      http.patch(`${API}/subscriptions/id-Kreis`, async () => {
        await gate.wait;
        answer = view({ subscriptions: [calendar('Kreis', { name: 'Kreisverband' })] });
        return HttpResponse.json({ success: true });
      })
    );
    const { user } = await mount();
    await user.click(await screen.findByRole('button', { name: 'Aktionen für Kreis' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Umbenennen' }));
    const dialog = await screen.findByRole('dialog', { name: 'Kalender umbenennen' });
    await user.clear(within(dialog).getByRole('textbox', { name: 'Name' }));
    await user.type(within(dialog).getByRole('textbox', { name: 'Name' }), 'Kreisverband');
    await user.click(within(dialog).getByRole('button', { name: 'Speichern' }));
    await user.click(within(dialog).getByRole('button', { name: 'Schließen' }));

    gate.release();

    expect(await screen.findByRole('checkbox', { name: 'Kreisverband' })).toBeChecked();
  });
  it('tells a refusal although the other way was looked at meanwhile', async () => {
    respond(view());
    const gate = slowAdd(409);
    const { user } = await mount();
    const dialog = await openNew(user, 'Kalender abonnieren');
    await user.type(within(dialog).getByRole('textbox', { name: 'Name' }), 'Kreis');
    await user.type(within(dialog).getByRole('textbox', { name: 'Adresse' }), LINK);
    await user.click(within(dialog).getByRole('button', { name: 'Abonnieren' }));
    await user.click(within(dialog).getByRole('radio', { name: 'Datei importieren' }));
    await user.click(within(dialog).getByRole('radio', { name: 'Per Link abonnieren' }));

    gate.release();

    expect(await within(dialog).findByText('Höchstens 20 Kalender')).toBeVisible();
  });
});

describe('a file with lines folded inside a letter', () => {
  it('keeps its umlauts', async () => {
    respond(view());
    const bodies: CalendarSubscriptionCreate[] = [];
    server.use(
      posted((body) => {
        bodies.push(body);
        return HttpResponse.json(
          { id: 'id-Ferien', name: body.name, kind: body.kind },
          { status: 201 }
        );
      })
    );
    const { user } = await mount();
    const dialog = await openNew(user, 'Kalender importieren');
    const bytes = new TextEncoder().encode('SUMMARY:Grün\r\nLOCATION:Büro');
    // Both umlauts are two bytes; a fold goes between the two of the first one.
    const split = bytes.indexOf(0xc3) + 1;
    const folded = new Uint8Array([...bytes.slice(0, split), 13, 10, 32, ...bytes.slice(split)]);

    await user.upload(
      within(dialog).getByLabelText('Datei (.ics)'),
      new File([folded], 'Ferien.ics', { type: 'text/calendar' })
    );
    await user.click(within(dialog).getByRole('button', { name: 'Importieren' }));

    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toMatchObject({ content: 'SUMMARY:Grün\r\nLOCATION:Büro' });
  });
});

describe('a click beside the dialog', () => {
  it('closes it only while nothing is typed or chosen', async () => {
    respond(view());
    const { user } = await mount();
    await openNew(user, 'Kalender abonnieren');
    await clickBeside();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    const dialog = await openNew(user, 'Kalender abonnieren');
    await user.type(within(dialog).getByRole('textbox', { name: 'Adresse' }), LINK);
    await clickBeside();
    expect(dialog).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    const again = await openNew(user, 'Kalender importieren');
    await user.upload(
      within(again).getByLabelText('Datei (.ics)'),
      new File(['x'.repeat(CALENDAR_MAX_FILE_BYTES + 1)], 'gross.ics')
    );
    await clickBeside();
    expect(again).toBeInTheDocument();
  });
});

describe('a picked file', () => {
  const pick = async (user: UserEvent, content: BlobPart) => {
    const dialog = await openNew(user, 'Kalender importieren');
    await user.upload(
      within(dialog).getByLabelText('Datei (.ics)'),
      new File([content], 'Alt.ics', { type: 'text/calendar' })
    );
    return dialog;
  };

  it('keeps the umlauts of an old Windows file', async () => {
    respond(view());
    const bodies: CalendarSubscriptionCreate[] = [];
    server.use(
      posted((body) => {
        bodies.push(body);
        return HttpResponse.json({ id: 'id-Alt', name: 'Alt', kind: 'file' }, { status: 201 });
      })
    );
    const { user } = await mount();
    // „Büro“ in Windows-1252.
    const dialog = await pick(user, new Uint8Array([0x42, 0xfc, 0x72, 0x6f]));
    await waitFor(() =>
      expect(within(dialog).getByRole('button', { name: 'Importieren' })).toBeEnabled()
    );
    await user.click(within(dialog).getByRole('button', { name: 'Importieren' }));

    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toMatchObject({ content: 'Büro' });
  });

  it('is named as empty', async () => {
    respond(view());
    const { user } = await mount();
    const dialog = await pick(user, '');

    expect(await within(dialog).findByText('Die Datei ist leer.')).toBeVisible();
    expect(within(dialog).getByRole('button', { name: 'Importieren' })).toBeDisabled();
  });
});

describe('a change while the range is still loading', () => {
  it('is not answered by the request from before it', async () => {
    const first = held();
    let asked = 0;
    server.use(
      calendarGet(API, async () => {
        asked += 1;
        if (asked > 1) return HttpResponse.json(view());
        await first.wait;
        return HttpResponse.json(view({ entries: [], subscriptions: [] }));
      }),
      posted(() =>
        HttpResponse.json({ id: 'id-Kreis', name: 'Kreis', kind: 'link' }, { status: 201 })
      )
    );
    const { user } = await mount();
    await waitFor(() => expect(asked).toBe(1));
    const dialog = await openNew(user, 'Kalender abonnieren');
    await user.type(within(dialog).getByRole('textbox', { name: 'Name' }), 'Kreis');
    await user.type(within(dialog).getByRole('textbox', { name: 'Adresse' }), LINK);
    await user.click(within(dialog).getByRole('button', { name: 'Abonnieren' }));

    expect(await screen.findByText('Kreistag')).toBeVisible();
    first.release();
    await settle();
    expect(screen.getByText('Kreistag')).toBeVisible();
    expect(asked).toBe(2);
  });
});

describe('a subscribed calendar in the sidebar', () => {
  const act_ = async (user: UserEvent, name: string, item: string) => {
    await user.click(await screen.findByRole('button', { name: `Aktionen für ${name}` }));
    await user.click(await screen.findByRole('menuitem', { name: item }));
  };

  it('is renamed', async () => {
    let answer = view();
    server.use(
      calendarGet(API, () => HttpResponse.json(answer)),
      http.patch(`${API}/subscriptions/id-Kreis`, async ({ request }) => {
        const { name } = calendarSubscriptionRenameSchema.parse(await request.json());
        answer = view({ subscriptions: [calendar('Kreis', { name })] });
        return HttpResponse.json({ success: true });
      })
    );
    const { user } = await mount();

    await act_(user, 'Kreis', 'Umbenennen');
    const dialog = await screen.findByRole('dialog', { name: 'Kalender umbenennen' });
    expect(await axe(dialog)).toHaveNoViolations();
    await user.clear(within(dialog).getByRole('textbox', { name: 'Name' }));
    await user.type(within(dialog).getByRole('textbox', { name: 'Name' }), 'Kreisverband');
    await user.click(within(dialog).getByRole('button', { name: 'Speichern' }));

    expect(await screen.findByRole('checkbox', { name: 'Kreisverband' })).toBeChecked();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('is removed after a question that names it', async () => {
    let answer = view();
    let removed = 0;
    server.use(
      calendarGet(API, () => HttpResponse.json(answer)),
      http.delete(`${API}/subscriptions/id-Kreis`, () => {
        removed += 1;
        answer = view({
          entries: [entry('Heimspiel', 'id-Verein')],
          subscriptions: [calendar('Verein')],
        });
        return HttpResponse.json({ success: true });
      })
    );
    const { user } = await mount();
    await screen.findByText('Kreistag');

    await act_(user, 'Kreis', 'Entfernen');
    const question = await screen.findByRole('alertdialog', { name: '„Kreis“ entfernen?' });
    expect(await axe(question)).toHaveNoViolations();
    await user.click(within(question).getByRole('button', { name: 'Abbrechen' }));
    expect(removed).toBe(0);

    await act_(user, 'Kreis', 'Entfernen');
    await user.click(await screen.findByRole('button', { name: 'Entfernen' }));

    await waitFor(() => expect(screen.queryByText('Kreistag')).not.toBeInTheDocument());
    expect(screen.queryByRole('checkbox', { name: 'Kreis' })).not.toBeInTheDocument();
    expect(screen.getByText('Heimspiel')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Kalender hinzufügen' })).toHaveFocus();
  });
});
