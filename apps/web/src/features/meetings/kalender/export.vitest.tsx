import {
  calendarFeedCreateSchema,
  calendarFeedQuerySchema,
  calendarFileQuerySchema,
  type CalendarFeed,
  type CalendarView,
} from '@gruenerator/contracts';
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { act, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { Route, Routes } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { server } from '../../../test/msw-server';
import { axe, renderWithProviders, screen, type userEvent } from '../../../test-utils';
import { downloadBlob } from '../../../utils/downloadFile';

import CalendarPage from './CalendarPage';
import { useCalendarStore } from './calendarStore';
import { calendarGet, projectApi, projectsAre, projectView } from './testProjects';

vi.mock('../../../components/common/LoginRequired/withAuthRequired', () => ({
  default: (Component: unknown) => Component,
}));
vi.mock('../../../utils/downloadFile', () => ({ downloadBlob: vi.fn(async () => {}) }));

const API = 'http://localhost/api/calendar';
const QUERY = '?ansicht=liste&datum=2027-01-12';
const LINK = 'https://gruenerator.example/api/calendar/feed/token.ics';
const MENU = 'Kalender teilen und exportieren';

const view: CalendarView = { entries: [], unavailable: [], connected: [], subscriptions: [] };

type UserEvent = ReturnType<typeof userEvent.setup>;

async function mount(route = `/meetings/kalender/mein${QUERY}`) {
  const rendered = renderWithProviders(
    <Routes>
      <Route path="/meetings/kalender/mein" element={<CalendarPage />} />
      <Route path="/meetings/kalender/:projekt" element={<CalendarPage />} />
    </Routes>,
    { route }
  );
  await act(async () => {});
  return rendered;
}

const open = async (user: UserEvent, item: string, title: string) => {
  await user.click(screen.getByRole('button', { name: MENU }));
  await user.click(await screen.findByRole('menuitem', { name: item }));
  return screen.findByRole('dialog', { name: title });
};
const openFile = (user: UserEvent) => open(user, 'Als Datei laden (.ics)', 'Als Datei laden');
const openLink = (user: UserEvent) => open(user, 'Link zum Abonnieren', 'Link zum Abonnieren');

/** The link as the server keeps it. */
function feedServer(initial: CalendarFeed | null) {
  const log = { feed: initial, created: [] as unknown[], removed: 0, asked: [] as string[] };
  server.use(
    calendarGet(
      `${API}/feed`,
      ({ request }) => {
        log.asked.push(new URL(request.url).searchParams.get('calendar')!);
        return HttpResponse.json({ feed: log.feed });
      },
      calendarFeedQuerySchema
    ),
    http.post(`${API}/feed`, async ({ request }) => {
      const body = calendarFeedCreateSchema.parse(await request.json());
      log.created.push(body);
      log.feed = { url: `${LINK}?${log.created.length}`, sources: body.sources };
      return HttpResponse.json(log.feed, { status: 201 });
    }),
    http.delete(`${API}/feed`, () => {
      log.removed += 1;
      log.feed = null;
      return HttpResponse.json({ success: true });
    })
  );
  return log;
}

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});

beforeEach(() => {
  useCalendarStore.setState({ hidden: [], projects: [] });
  localStorage.clear();
  window.innerWidth = 1024;
  vi.mocked(downloadBlob).mockClear();
  server.use(
    projectsAre(),
    calendarGet(API, () => HttpResponse.json(view))
  );
});

const box = (dialog: HTMLElement, name: string) => within(dialog).getByRole('checkbox', { name });

describe('a calendar as a file', () => {
  const file = (answer: () => Response) => {
    const asked: string[] = [];
    server.use(
      calendarGet(
        `${API}/file.ics`,
        ({ request }) => {
          asked.push(new URL(request.url).search);
          return answer();
        },
        calendarFileQuerySchema
      )
    );
    return asked;
  };
  const ics = () =>
    new HttpResponse('BEGIN:VCALENDAR', { headers: { 'Content-Type': 'text/calendar' } });

  it('holds the chosen kinds, recordings only when asked for', async () => {
    const asked = file(ics);
    const { user } = await mount();
    const dialog = await openFile(user);
    expect(box(dialog, 'Aufnahmen')).not.toBeChecked();
    expect(box(dialog, 'Aufnahmen')).toHaveAccessibleDescription(
      'Aufnahmen verraten, mit wem du dich wann getroffen hast.'
    );
    expect(await axe(dialog)).toHaveNoViolations();

    await user.click(within(dialog).getByRole('button', { name: 'Datei laden' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(asked).toEqual(['?calendar=mine&sources=poll%2Ccard']);
    const [blob, name] = vi.mocked(downloadBlob).mock.calls[0]!;
    expect(name).toBe('kalender.ics');
    expect(await blob.text()).toBe('BEGIN:VCALENDAR');
    expect(screen.getByRole('button', { name: MENU })).toHaveFocus();
  });

  it('needs at least one kind', async () => {
    const { user } = await mount();
    const dialog = await openFile(user);

    await user.click(box(dialog, 'Umfragen'));
    await user.click(box(dialog, 'Aufgaben'));

    expect(within(dialog).getByRole('button', { name: 'Datei laden' })).toBeDisabled();
    expect(dialog).toHaveTextContent('Wähle mindestens eine Art aus.');
  });

  it('says that nothing was loaded while a part cannot be read', async () => {
    file(() => HttpResponse.json({ error: 'nicht lesbar' }, { status: 503 }));
    const { user } = await mount();
    const dialog = await openFile(user);

    await user.click(within(dialog).getByRole('button', { name: 'Datei laden' }));

    expect(await within(dialog).findByText(/Es wurde nichts geladen/)).toBeVisible();
    expect(downloadBlob).not.toHaveBeenCalled();
  });

  it('is offered for the calendar of a project', async () => {
    server.use(calendarGet(projectApi('klima-Ab3xK9'), () => HttpResponse.json(projectView())));
    const asked = file(ics);
    const { user } = await mount(`/meetings/kalender/klima-Ab3xK9${QUERY}`);
    const dialog = await openFile(user);

    await user.click(box(dialog, 'Aufnahmen'));
    await user.click(within(dialog).getByRole('button', { name: 'Datei laden' }));

    await waitFor(() => expect(downloadBlob).toHaveBeenCalled());
    expect(asked).toEqual(['?calendar=klima-Ab3xK9&sources=recording%2Cpoll%2Ccard']);
  });
});

describe('the link to subscribe to a calendar', () => {
  it('is created, copied, replaced and turned off', async () => {
    const api = feedServer(null);
    const { user } = await mount();
    const dialog = await openLink(user);
    expect(dialog).toHaveTextContent('sieht die Termine ohne Anmeldung');
    expect(dialog).toHaveTextContent('Google, Outlook und abonnierte Kalender sind nie darin.');

    await user.click(await within(dialog).findByRole('button', { name: 'Link erstellen' }));
    const link = await within(dialog).findByRole('textbox', { name: 'Link' });
    expect(link).toHaveValue(`${LINK}?1`);
    expect(api.created).toEqual([{ calendar: 'mine', sources: ['poll', 'card'] }]);
    expect(await axe(dialog)).toHaveNoViolations();

    await user.click(within(dialog).getByRole('button', { name: 'Link kopieren' }));
    expect(await navigator.clipboard.readText()).toBe(`${LINK}?1`);
    expect(await within(dialog).findByRole('button', { name: 'Kopiert' })).toBeVisible();

    // Other kinds mean a new link, and the old one only goes after a question.
    await user.click(box(dialog, 'Aufnahmen'));
    expect(dialog).toHaveTextContent(
      'Die Auswahl gilt erst für einen neuen Link. Der jetzige zeigt weiter: Umfragen, Aufgaben.'
    );
    await user.click(within(dialog).getByRole('button', { name: 'Neuen Link erstellen' }));
    let question = await screen.findByRole('alertdialog', { name: 'Neuen Link erstellen?' });
    expect(question).toHaveTextContent('Der alte Link funktioniert dann nicht mehr.');
    await user.click(within(question).getByRole('button', { name: 'Abbrechen' }));
    expect(api.created).toHaveLength(1);
    await user.click(within(dialog).getByRole('button', { name: 'Neuen Link erstellen' }));
    await user.click(await screen.findByRole('button', { name: 'Neu erstellen' }));

    await waitFor(() => expect(link).toHaveValue(`${LINK}?2`));
    expect(api.created[1]).toEqual({ calendar: 'mine', sources: ['recording', 'poll', 'card'] });
    expect(within(dialog).getByRole('button', { name: 'Link kopieren' })).toBeVisible();

    await user.click(within(dialog).getByRole('button', { name: 'Link abschalten' }));
    question = await screen.findByRole('alertdialog', { name: 'Link abschalten?' });
    expect(await axe(question)).toHaveNoViolations();
    await user.click(within(question).getByRole('button', { name: 'Abschalten' }));

    expect(await within(dialog).findByRole('button', { name: 'Link erstellen' })).toBeVisible();
    expect(within(dialog).queryByRole('textbox', { name: 'Link' })).not.toBeInTheDocument();
    expect(api.removed).toBe(1);
  });

  it('shows the existing link of a project with its kinds', async () => {
    server.use(calendarGet(projectApi('klima-Ab3xK9'), () => HttpResponse.json(projectView())));
    const api = feedServer({ url: LINK, sources: ['card'] });
    const { user } = await mount(`/meetings/kalender/klima-Ab3xK9${QUERY}`);
    const dialog = await openLink(user);

    expect(await within(dialog).findByRole('textbox', { name: 'Link' })).toHaveValue(LINK);
    expect(box(dialog, 'Aufgaben')).toBeChecked();
    expect(box(dialog, 'Umfragen')).not.toBeChecked();
    expect(api.asked).toEqual(['klima-Ab3xK9']);
    expect(api.created).toHaveLength(0);
  });

  it('offers no new link while it cannot tell whether there is one', async () => {
    server.use(
      http.get(`${API}/feed`, () => HttpResponse.json({ error: 'kaputt' }, { status: 500 }))
    );
    const { user } = await mount();
    const dialog = await openLink(user);

    expect(await within(dialog).findByText('kaputt')).toBeVisible();
    expect(
      within(dialog).queryByRole('button', { name: /Link erstellen/ })
    ).not.toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Nochmal versuchen' })).toBeVisible();
  });
});
