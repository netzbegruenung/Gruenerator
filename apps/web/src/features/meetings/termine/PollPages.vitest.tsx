import { SCHEDULE_POLL_COPY } from '@gruenerator/contracts';
import {
  type SchedulePoll,
  type SchedulePollOption,
  type SchedulePollVotes,
} from '@gruenerator/contracts';
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { Toaster } from '@gruenerator/ui';
import { act, waitFor, within } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import { Route, Routes, useLocation } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAuthStore } from '../../../stores/authStore';
import { server } from '../../../test/msw-server';
import { axe, renderWithProviders, screen } from '../../../test-utils';
import { signInWithCalendarOnly } from '../kalender/testProjects';
import MeetingsPage from '../MeetingsPage';

import EditPollPage from './EditPollPage';
import NewPollPage from './NewPollPage';
import PollPage from './PollPage';
import { ACCOUNT_VIEW, EVENING, GUEST_VIEW, POLL, POLL_ID, TOKEN, WHOLE_DAY } from './testPoll';

vi.mock('../../../components/common/LoginRequired/withAuthRequired', () => ({
  default: (Component: unknown) => Component,
}));
const downloadBlob = vi.hoisted(() => vi.fn(async (_blob: Blob, _name: string) => {}));
vi.mock('../../../utils/downloadFile', () => ({ downloadBlob }));
vi.mock('../../groups/hooks/useGroups', () => ({ useGroups: () => ({ userGroups: [] }) }));

const API = 'http://localhost/api/schedule-polls';
const SHARED = `${API}/shared/${TOKEN}`;
const MATCH = `${API}/match/${TOKEN}`;
const NO_CALENDAR = { options: [], read: [], unreadable: [] };
const ALL_NO = { [EVENING]: 'no', [WHOLE_DAY]: 'no' } as const;

let poll: SchedulePoll;
let sent: { method: string; path: string; body: unknown }[];

function Path() {
  const { pathname, search } = useLocation();
  return <output data-testid="path">{pathname + search}</output>;
}

async function mount(route = `/termine/${TOKEN}`) {
  const view = renderWithProviders(
    <>
      <Toaster />
      <Path />
      <Routes>
        <Route path="/meetings/termine" element={<MeetingsPage />} />
        <Route path="/meetings/termine/neu" element={<NewPollPage />} />
        <Route path="/termine/:token" element={<PollPage />} />
        <Route path="/termine/:token/bearbeiten" element={<EditPollPage />} />
      </Routes>
    </>,
    { route }
  );
  await act(async () => {});
  return view;
}
const button = (name: string | RegExp) => screen.findByRole('button', { name });
/** The tile of the evening date in the given state. */
const tileOf = (state: string) => button(new RegExp(`10. Januar.*18:00.*: ${state}$`));
const answered = (votes: SchedulePollVotes): SchedulePoll => ({
  ...ACCOUNT_VIEW,
  myAnswer: { name: 'Ich', votes },
});
const withOptions = (options: Partial<SchedulePollOption>[]): SchedulePoll => ({
  ...ACCOUNT_VIEW,
  options: options.map((option, i) => ({
    ...POLL.options[0],
    id: `aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa${i}`,
    endTime: null,
    yes: 0,
    maybe: 0,
    no: 0,
    ...option,
  })),
});

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});

beforeEach(() => {
  downloadBlob.mockClear();
  useAuthStore.setState({ user: { id: 'u1', is_admin: true } as never, locale: 'de-DE' });
  poll = structuredClone(POLL);
  sent = [];
  const record = async (request: Request) => {
    const text = await request.text();
    sent.push({
      method: request.method,
      path: new URL(request.url).pathname.replace('/api/schedule-polls', ''),
      body: text ? (JSON.parse(text) as unknown) : null,
    });
  };
  server.use(
    http.get(SHARED, () => HttpResponse.json(poll)),
    http.get(MATCH, () => HttpResponse.json(NO_CALENDAR)),
    http.put(`${SHARED}/answer`, async ({ request }) => {
      await record(request);
      return HttpResponse.json(poll);
    }),
    http.all(`${API}/${POLL_ID}*`, async ({ request }) => {
      await record(request);
      return HttpResponse.json({ success: true });
    })
  );
});

describe('the poll page', () => {
  it('goes from no to yes, „zur Not“ and back, and saves what was not chosen as a no', async () => {
    poll = ACCOUNT_VIEW;
    const { container, user } = await mount();
    const tile = await tileOf('nein');
    // Three states, so none of them is „pressed“.
    expect(tile).not.toHaveAttribute('aria-pressed');
    await user.click(tile);
    expect(tile).toHaveAccessibleName(/18:00.*: ja$/);
    await user.click(tile);
    expect(tile).toHaveAccessibleName(/18:00.*: zur not$/);
    await user.click(tile);
    expect(tile).toHaveAccessibleName(/18:00.*: nein$/);
    await user.click(tile);
    expect(screen.getByText('1 passt, 0 zur Not')).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
    poll = { ...ACCOUNT_VIEW, myAnswer: { name: 'Ich', votes: ALL_NO } };
    await user.click(await button('Antwort speichern'));
    // The result follows.
    expect(await button('Meine Antwort ändern')).toBeInTheDocument();
    expect(sent).toEqual([
      {
        method: 'PUT',
        path: `/shared/${TOKEN}/answer`,
        body: { votes: { [EVENING]: 'yes', [WHOLE_DAY]: 'no' } },
      },
    ]);
  });

  it('saves an answer without a single yes', async () => {
    poll = ACCOUNT_VIEW;
    const { user } = await mount();
    await user.click(await button('Antwort speichern'));
    await waitFor(() => expect(sent[0]?.body).toEqual({ votes: ALL_NO }));
  });

  it('shows a guest numbers, no names and no card, and wants a name for the answer', async () => {
    poll = GUEST_VIEW;
    const { container, user } = await mount();
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(POLL.title);
    expect(screen.getByText(`Von ${POLL.ownerName}`)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Teilen' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Menü/ })).not.toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();

    await user.click(await tileOf('nein'));
    await user.click(await button('Antwort speichern'));
    const nameField = screen.getByRole('textbox', { name: 'Dein Name' });
    expect(nameField).toHaveFocus();
    expect(screen.getByText('Trag noch deinen Namen ein.')).toBeInTheDocument();
    expect(sent).toEqual([]);
    await user.type(nameField, ' Gast ');
    const votes = { [EVENING]: 'yes', [WHOLE_DAY]: 'no' } as const;
    poll = { ...GUEST_VIEW, myAnswer: { name: 'Gast', votes } };
    await user.click(await button('Antwort speichern'));

    expect(await screen.findByText('Antwort gespeichert')).toBeInTheDocument();
    expect(sent[0]?.body).toEqual({ name: 'Gast', votes });
    expect(screen.getByText('1 kann, 1 zur Not')).toBeInTheDocument();
    expect(screen.queryByText('Passt am besten')).not.toBeInTheDocument();
    expect(screen.queryByText(/Tarik|Freda/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /18:00/ })).not.toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('shows people with an account who can, and nothing to manage', async () => {
    poll = answered({ [EVENING]: 'maybe', [WHOLE_DAY]: 'no' });
    const { user } = await mount();
    const card = await screen.findByRole('region', { name: 'Passt am besten' });
    expect(card).toHaveTextContent(/10\. Januar.*Freda/);
    expect(screen.queryByRole('button', { name: /festlegen/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Menü/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Teilen' })).not.toBeInTheDocument();

    // Tapping another date shows that one instead.
    const other = screen.getByRole('button', { name: /12\. Januar/ });
    expect(other).toHaveAttribute('aria-pressed', 'false');
    await user.click(other);
    expect(other).toHaveAttribute('aria-pressed', 'true');
    expect(await screen.findByRole('region', { name: 'Ausgewählt' })).toHaveTextContent(
      /12\. Januar.*ganztägig/
    );
  });

  it('goes back to the result without saving, and drops the changes', async () => {
    poll = answered({ [EVENING]: 'maybe', [WHOLE_DAY]: 'no' });
    const { user } = await mount();
    await user.click(await button('Meine Antwort ändern'));
    expect(await button('Antwort speichern')).toBeDisabled();
    await user.click(await tileOf('zur not'));
    expect(await button('Antwort speichern')).toBeEnabled();
    await user.click(await button('Abbrechen'));
    await user.click(await button('Meine Antwort ändern'));
    expect(await tileOf('zur not')).toBeInTheDocument();
    expect(sent).toEqual([]);
  });

  it('withdraws the answer and starts over', async () => {
    poll = answered({ [EVENING]: 'yes', [WHOLE_DAY]: 'no' });
    const { user } = await mount();
    await user.click(await button('Meine Antwort ändern'));
    server.use(
      http.delete(`${SHARED}/answer`, async ({ request }) => {
        sent.push({ method: request.method, path: '', body: null });
        return HttpResponse.json(ACCOUNT_VIEW);
      })
    );
    await user.click(await button('Antwort zurückziehen'));
    expect(await screen.findByText('Deine Antwort ist zurückgezogen.')).toBeInTheDocument();
    expect(await tileOf('nein')).toBeInTheDocument();
    expect(await button('Antwort speichern')).toBeEnabled();
    expect(sent).toHaveLength(1);
  });

  it('can save again once a date was added', async () => {
    // Nothing for the whole day: it came after the answer.
    poll = answered({ [EVENING]: 'yes' });
    const { user } = await mount();
    await user.click(await button('Meine Antwort ändern'));
    expect(screen.getByRole('button', { name: /12\. Januar.*: nein$/ })).toBeInTheDocument();
    await user.click(await button('Antwort speichern'));
    await waitFor(() =>
      expect(sent[0]?.body).toEqual({ votes: { [EVENING]: 'yes', [WHOLE_DAY]: 'no' } })
    );
  });

  it('chooses all times of a long day, and none', async () => {
    poll = withOptions(['17:00', '18:00', '19:00'].map((startTime) => ({ startTime })));
    const { container, user } = await mount();
    const yes = () => screen.queryAllByRole('button', { name: /: ja$/ });
    await user.click(await button(/^Alle auswählen, .*10\. Januar/));
    expect(yes()).toHaveLength(3);
    await user.click(await button(/^Keine auswählen, .*10\. Januar/));
    expect(yes()).toHaveLength(0);
    expect(await axe(container)).toHaveNoViolations();
  });

  it('says when several dates are equally good', async () => {
    poll = {
      ...withOptions([
        { startTime: '17:00', yes: 1 },
        { startTime: '18:00', endTime: '20:00', yes: 2 },
        { startTime: '19:00', yes: 2 },
      ]),
      myAnswer: { name: 'Ich', votes: {} },
    };
    await mount();
    expect(
      await screen.findByRole('region', { name: 'Einer von 2 gleich guten Terminen' })
    ).toHaveTextContent('18:00–20:00');
  });

  it('highlights nothing before the first yes, until a date is tapped', async () => {
    poll = { ...withOptions([{ no: 1 }, { no: 1 }]), myAnswer: { name: 'Ich', votes: {} } };
    const { user } = await mount();
    const [first] = await screen.findAllByRole('button', { name: /10\. Januar.*0 können/ });
    expect(screen.queryByText('Ausgewählt')).not.toBeInTheDocument();
    await user.click(first);
    expect(await screen.findByRole('region', { name: 'Ausgewählt' })).toBeInTheDocument();
  });

  it('keeps what was chosen when saving fails, and says why', async () => {
    poll = ACCOUNT_VIEW;
    server.use(
      http.put(`${SHARED}/answer`, () =>
        HttpResponse.json(
          { error: 'Diese Terminumfrage nimmt keine Antworten mehr an.', code: 'POLL_CLOSED' },
          { status: 409 }
        )
      )
    );
    const { user } = await mount();
    await user.click(await tileOf('nein'));
    await user.click(await button('Antwort speichern'));
    expect(await screen.findByText(/nimmt keine Antworten mehr an/)).toBeInTheDocument();
    expect(await tileOf('ja')).toBeInTheDocument();
  });

  it('drops the vote on a date that was removed meanwhile', async () => {
    poll = ACCOUNT_VIEW;
    server.use(
      http.put(
        `${SHARED}/answer`,
        () => {
          poll = { ...ACCOUNT_VIEW, options: [POLL.options[1]] };
          return HttpResponse.json(
            { error: 'Diesen Termin gibt es nicht mehr.', code: 'UNKNOWN_OPTION' },
            { status: 409 }
          );
        },
        { once: true }
      )
    );
    const { user } = await mount();
    await user.click(await tileOf('nein'));
    await user.click(await button('Antwort speichern'));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /10\. Januar/ })).not.toBeInTheDocument()
    );
    await user.click(await button('Antwort speichern'));
    await waitFor(() => expect(sent[0]?.body).toEqual({ votes: { [WHOLE_DAY]: 'no' } }));
  });

  it('lets the owner fix a date after asking, and remove an answer', async () => {
    const { container, user } = await mount();
    expect(await screen.findByRole('region', { name: 'Passt am besten' })).toHaveTextContent(
      /10\. Januar.*18:00/
    );
    await user.click(await button('Termin festlegen'));
    const yes = await button('Ja, festlegen');
    expect(yes).toHaveFocus();
    expect(screen.getByText(/Danach kann niemand mehr antworten/)).toBeInTheDocument();
    await user.click(await button('Abbrechen'));
    expect(await button('Termin festlegen')).toHaveFocus();
    expect(sent).toEqual([]);
    await user.click(await button('Termin festlegen'));
    expect(await axe(container)).toHaveNoViolations();
    await user.click(await button('Ja, festlegen'));
    await waitFor(() =>
      expect(sent).toEqual([
        { method: 'PUT', path: `/${POLL_ID}/decision`, body: { optionId: EVENING } },
      ])
    );

    sent = [];
    await user.click(await button(/Menü der Umfrage/));
    await user.click(await screen.findByRole('menuitem', { name: 'Antworten verwalten' }));
    await user.click(await button('Antwort von Tarik entfernen'));
    const question = await screen.findByRole('alertdialog');
    await user.click(within(question).getByRole('button', { name: 'Entfernen' }));
    await waitFor(() =>
      expect(sent.map(({ method, path }) => `${method} ${path}`)).toEqual([
        `DELETE /${POLL_ID}/answers/77777777-7777-4777-8777-777777777777`,
      ])
    );
  });

  it('still lets the owner fix a date when the time to answer is over', async () => {
    poll = { ...POLL, status: 'closed' };
    const { user } = await mount();
    expect(await screen.findByText(/kannst du sie verlängern/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /antworten$/ })).not.toBeInTheDocument();
    await user.click(await button('Termin festlegen'));
    expect(screen.queryByText(/niemand mehr antworten/)).not.toBeInTheDocument();
    await user.click(await button('Ja, festlegen'));
    await waitFor(() => expect(sent[0]?.body).toEqual({ optionId: EVENING }));
  });

  it('shows the fixed date, saves it as a calendar file and takes no more answers', async () => {
    poll = { ...ACCOUNT_VIEW, status: 'decided' };
    poll.options = poll.options.map((o) => ({ ...o, isChosen: o.id === EVENING }));
    const { user } = await mount();
    const decision = await screen.findByRole('region', { name: 'Der Termin steht fest' });
    expect(decision).toHaveTextContent(/10\. Januar/);
    expect(screen.queryByRole('button', { name: /antworten$|ändern$/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /12\. Januar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Wieder öffnen' })).not.toBeInTheDocument();
    await user.click(await button('In Kalender speichern'));
    const [blob, name] = downloadBlob.mock.calls[0];
    expect(name).toBe('termin.ics');
    expect(await blob.text()).toContain('SUMMARY:Vorstand im Januar');
  });

  it('leads to the calendar when it was unlocked on „Next“', async () => {
    server.use(signInWithCalendarOnly());
    poll = { ...answered({ [EVENING]: 'yes' }), status: 'decided' };
    poll.options = poll.options.map((o) => ({ ...o, isChosen: o.id === EVENING }));
    await mount();
    expect(await screen.findByRole('link', { name: 'Im Kalender ansehen' })).toBeVisible();
  });

  it.each([
    ['who answered', answered({ [EVENING]: 'yes' }), true, true],
    ['who owns it', POLL, true, true],
    ['who did not answer', ACCOUNT_VIEW, true, false],
    ['without the calendar', answered({ [EVENING]: 'yes' }), false, false],
  ])('says that a fixed date is in the calendar: %s', async (_, seen, is_admin, isSaid) => {
    server.use(
      http.get('http://localhost/api/early-access', () => HttpResponse.json({ entries: [] }))
    );
    useAuthStore.setState({ user: { id: 'u1', is_admin } as never });
    poll = { ...seen, status: 'decided' };
    poll.options = poll.options.map((o) => ({ ...o, isChosen: o.id === EVENING }));
    await mount();
    await screen.findByRole('region', { name: 'Der Termin steht fest' });
    const link = screen.queryByRole('link', { name: 'Im Kalender ansehen' });
    if (isSaid) {
      const day = POLL.options.find((o) => o.id === EVENING)!.day;
      expect(link).toHaveAttribute('href', `/meetings/kalender/mein?ansicht=liste&datum=${day}`);
      expect(await button('Als Datei laden (.ics)')).toBeInTheDocument();
    } else {
      expect(link).not.toBeInTheDocument();
      expect(await button('In Kalender speichern')).toBeInTheDocument();
    }
  });

  it('opens the share dialog for a new poll', async () => {
    const { user } = await mount(`/termine/${TOKEN}?teilen=1`);
    const dialog = await screen.findByRole('dialog', { name: `${SCHEDULE_POLL_COPY.name} teilen` });
    await user.click(within(dialog).getByRole('switch', { name: 'Auch ohne Konto' }));
    await waitFor(() => expect(sent[0]?.body).toEqual({ linkAccess: 'account' }));
  });

  it('offers the login on 401 and says when the poll is gone', async () => {
    const answer = (status: number, code: string) =>
      server.use(http.get(SHARED, () => HttpResponse.json({ error: 'Nein', code }, { status })));
    useAuthStore.setState({ user: null });
    answer(401, 'LOGIN_REQUIRED');
    const first = await mount();
    expect(await button('Anmelden')).toBeInTheDocument();
    first.unmount();
    answer(404, 'NOT_FOUND');
    await mount();
    expect(await screen.findByRole('heading', { name: 'Nicht verfügbar' })).toBeInTheDocument();
  });
});

describe('the calendar hint', () => {
  const calendar = (body: object) =>
    server.use(http.get(MATCH, () => HttpResponse.json({ ...NO_CALENDAR, ...body })));

  it('shows what is on at each date', async () => {
    poll = ACCOUNT_VIEW;
    calendar({
      options: [
        { optionId: EVENING, fit: 'busy', events: ['17:00–19:00 „Vorstand“'] },
        { optionId: WHOLE_DAY, fit: 'free', events: [] },
      ],
      read: ['eigene Termine'],
    });
    const { container, user } = await mount();
    expect(await screen.findByText('Nur du siehst deine Termine.')).toBeInTheDocument();
    const tile = await tileOf('nein');
    expect(tile).toHaveAccessibleDescription(/belegt.*17:00–19:00 „Vorstand“/);
    expect(screen.getByRole('button', { name: /12\. Januar/ })).toHaveAccessibleDescription('frei');
    // A hint, never an answer.
    expect(screen.getByText('0 passen, 0 zur Not')).toBeInTheDocument();
    await user.click(tile);
    expect(tile).toHaveAccessibleName(/: ja$/);
    expect(await axe(container)).toHaveNoViolations();
  });

  it('answers while the calendar still loads', async () => {
    poll = ACCOUNT_VIEW;
    server.use(http.get(MATCH, () => delay('infinite')));
    const { user } = await mount();
    await user.click(await button('Antwort speichern'));
    await waitFor(() => expect(sent[0]?.body).toEqual({ votes: ALL_NO }));
  });

  it.each([
    ['guests', GUEST_VIEW, true],
    ['who may not use the calendar', ACCOUNT_VIEW, false],
  ])('%s see no calendar hint', async (_, seen, is_admin) => {
    useAuthStore.setState({ user: { id: 'u1', is_admin } as never });
    poll = seen;
    const asked = vi.fn();
    server.use(
      http.get(MATCH, () => {
        asked();
        return HttpResponse.json(NO_CALENDAR);
      })
    );
    await mount();
    expect(await tileOf('nein')).not.toHaveAttribute('aria-describedby');
    expect(screen.queryByText(/Nur du siehst/)).not.toBeInTheDocument();
    expect(asked).not.toHaveBeenCalled();
  });

  it('names a calendar that could not be read', async () => {
    poll = ACCOUNT_VIEW;
    calendar({ unreadable: ['Google Kalender'] });
    const { container } = await mount();
    expect(await screen.findByText(/nicht berücksichtigt: Google Kalender\./)).toBeInTheDocument();
    expect(await tileOf('nein')).not.toHaveAttribute('aria-describedby');
    expect(screen.queryByText('frei')).not.toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('the list', () => {
  const row = {
    id: POLL_ID,
    shareToken: TOKEN,
    title: POLL.title,
    status: 'open',
    closesOn: null,
    isOwner: true,
    ownerName: 'Mira',
    answerCount: 1,
    optionCount: 2,
    createdAt: '2098-12-01T09:00:00.000Z',
    firstDay: '2099-01-10',
    lastDay: '2099-01-12',
    chosen: null,
  };

  it('leads to the polls and to a new one', async () => {
    server.use(http.get(API, () => HttpResponse.json({ polls: [row] })));
    const { container, user } = await mount('/meetings/termine');
    expect(
      await screen.findByRole('link', { name: /Vorstand im Januar.*1\sAntwort/ })
    ).toHaveAttribute('href', `/termine/${TOKEN}`);
    expect(await axe(container)).toHaveNoViolations();
    await user.click(await button('Neu'));
    await user.click(await screen.findByRole('menuitem', { name: SCHEDULE_POLL_COPY.name }));
    expect(screen.getByTestId('path')).toHaveTextContent('/meetings/termine/neu');
  });

  it('does not look empty when it could not be loaded', async () => {
    server.use(http.get(API, () => HttpResponse.json({}, { status: 500 })));
    await mount('/meetings/termine');
    expect(await button('Nochmal versuchen')).toBeInTheDocument();
    expect(screen.queryByText(/Noch keine Umfragen/)).not.toBeInTheDocument();
  });
});

describe('the form', () => {
  it('creates a poll and opens it with the share dialog', async () => {
    server.use(
      http.post(API, async ({ request }) => {
        sent.push({ method: 'POST', path: '', body: await request.json() });
        return HttpResponse.json({ id: POLL_ID, shareToken: TOKEN }, { status: 201 });
      })
    );
    const { container, user } = await mount('/meetings/termine/neu');
    expect(await button('Umfrage erstellen')).toBeDisabled();
    expect(screen.getByText('Noch kein Termin')).toBeInTheDocument();

    // The next month has no days in the past.
    const grid = screen.getByRole('grid');
    await user.click(screen.getByRole('button', { name: /next month|nächst/i }));
    const days = within(grid.isConnected ? grid : screen.getByRole('grid'));
    const day = days.getAllByRole('button').find((b) => b.textContent === '15')!;
    await user.click(day);
    // The calendar is updated, not rebuilt, so the keyboard stays where it was.
    expect(day).toHaveFocus();
    expect(await screen.findByLabelText(/^Beginn am/)).toHaveValue('18:00');
    // Buttons inside the form must not send it.
    await user.click(screen.getByRole('button', { name: /^Weitere Uhrzeit am/ }));
    expect(screen.getByText('2 Termine')).toBeInTheDocument();
    const [extra] = screen.getAllByRole('button', { name: /entfernen$/ });
    await user.click(extra);
    await user.click(screen.getByRole('button', { name: 'Umfrage erstellen' }));
    expect(screen.getByText('Gib der Umfrage einen Titel.')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Titel' })).toHaveFocus();
    expect(sent).toEqual([]);
    await user.type(screen.getByRole('textbox', { name: 'Titel' }), 'Vorstand');
    expect(await axe(container)).toHaveNoViolations();
    await user.click(screen.getByRole('button', { name: 'Umfrage erstellen' }));

    await waitFor(() =>
      expect(screen.getByTestId('path')).toHaveTextContent(`/termine/${TOKEN}?teilen=1`)
    );
    expect(sent[0].body).toMatchObject({
      title: 'Vorstand',
      linkAccess: 'account',
      options: [
        { day: expect.stringMatching(/-15$/) as string, startTime: '20:00', endTime: '22:00' },
      ],
    });
  });

  it('picks a time from the list a click opens, or takes a typed one', async () => {
    const { container, user } = await mount(`/termine/${TOKEN}/bearbeiten`);
    const start = await screen.findByRole('combobox', { name: /^Beginn am/ });
    const end = screen.getByRole('combobox', { name: /^Ende am/ });
    expect([start, end].map((input) => (input as HTMLInputElement).value)).toEqual([
      '18:00',
      '20:00',
    ]);
    await user.click(start);
    expect(await screen.findByRole('option', { name: '18:00' })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    expect(await axe(container)).toHaveNoViolations();
    await user.click(screen.getByRole('option', { name: '18:45' }));
    expect(start).toHaveValue('18:45');
    // The date stays as long as it was.
    expect(end).toHaveValue('20:45');

    await user.clear(start);
    await user.type(start, '1910');
    await user.tab();
    expect(start).toHaveValue('19:10');
    expect(end).toHaveValue('21:10');

    await user.clear(start);
    await user.type(start, '9{Enter}');
    expect(start).toHaveValue('09:00');

    // No time: the old one stays. An end may be left open, a start may not.
    await user.clear(start);
    await user.type(start, '99{Enter}');
    await user.tab();
    expect(start).toHaveValue('09:00');
    await user.clear(start);
    await user.tab();
    expect(start).toHaveValue('09:00');
    await user.clear(end);
    await user.tab();
    expect(end).toHaveValue('');

    await user.click(end);
    expect(await screen.findByRole('option', { name: '09:15' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: '09:00' })).not.toBeInTheDocument();

    // Typing suggests nothing before the start either, only what was typed.
    await user.type(end, '8');
    await waitFor(() =>
      expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['08:00'])
    );
    await user.tab();
    expect(screen.getAllByText('Das Ende muss nach dem Beginn liegen.')).not.toHaveLength(0);
  });

  it('shows the same dates in the week, and edits them there with the keyboard', async () => {
    const { container, user } = await mount(`/termine/${TOKEN}/bearbeiten`);
    await user.click(await screen.findByRole('radio', { name: 'Woche' }));
    const cell = (name: RegExp) => screen.getByRole('gridcell', { name });
    expect(cell(/10\. Januar 2099, 18:00/)).toHaveAttribute('aria-selected', 'true');
    expect(cell(/10\. Januar 2099, 19:30/)).toHaveAttribute('aria-selected', 'true');
    expect(cell(/10\. Januar 2099, 20:00/)).toHaveAttribute('aria-selected', 'false');
    // One tab stop for the whole grid.
    expect(
      screen.getAllByRole('gridcell').filter((c) => c.getAttribute('tabindex') === '0')
    ).toHaveLength(1);
    expect(await axe(container)).toHaveNoViolations();

    act(() => cell(/10\. Januar 2099, 20:00/).focus());
    await user.keyboard('{ArrowDown}{Enter}');
    expect(screen.getByText('3 Termine')).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Monat' }));
    expect(
      screen.getAllByLabelText(/^Beginn am/).map((input) => (input as HTMLInputElement).value)
    ).toEqual(['18:00', '20:30']);
  });

  it('asks before a change throws answers away', async () => {
    const { user } = await mount(`/termine/${TOKEN}/bearbeiten`);
    await user.click(await button(/10\. .*18:00 entfernen/));
    await user.click(await button('Speichern'));
    const dialog = await screen.findByRole('alertdialog', { name: 'Antworten verwerfen?' });
    expect(sent).toEqual([]);
    await user.click(within(dialog).getByRole('button', { name: 'Trotzdem speichern' }));
    await waitFor(() =>
      expect(sent[0]?.body).toMatchObject({
        removeOptionIds: [EVENING],
        addOptions: [],
        discardVotes: true,
      })
    );
  });

  it('sends only what changed, against what the form started from', async () => {
    const { user } = await mount(`/termine/${TOKEN}/bearbeiten`);
    await user.type(await screen.findByRole('textbox', { name: 'Titel' }), '!');
    await user.click(await button('Speichern'));
    await waitFor(() =>
      expect(sent[0]?.body).toEqual({
        title: `${POLL.title}!`,
        addOptions: [],
        removeOptionIds: [],
        discardVotes: false,
      })
    );
  });

  it('is not for people who did not create the poll', async () => {
    poll = ACCOUNT_VIEW;
    await mount(`/termine/${TOKEN}/bearbeiten`);
    expect(await screen.findByText(/Nur wer die Umfrage angelegt hat/)).toBeInTheDocument();
  });
});
