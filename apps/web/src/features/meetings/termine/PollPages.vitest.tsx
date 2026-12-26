import { type SchedulePoll } from '@gruenerator/contracts';
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { Toaster } from '@gruenerator/ui';
import { act, fireEvent, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAuthStore } from '../../../stores/authStore';
import { server } from '../../../test/msw-server';
import { axe, renderWithProviders, screen } from '../../../test-utils';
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
const EVENING_LABEL = /Deine Antwort für .*10\. Januar.*18:00/;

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
const resize = (width: number) => act(() => void (window.innerWidth = width));
const button = (name: string | RegExp) => screen.findByRole('button', { name });
const choose = async (name: string) =>
  within(await screen.findByRole('radiogroup', { name: EVENING_LABEL })).getByRole('radio', {
    name,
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

afterEach(() => {
  resize(1024);
  vi.restoreAllMocks();
});

describe('the poll page', () => {
  it('shows a guest numbers, no names, and wants a name for the answer', async () => {
    poll = GUEST_VIEW;
    const { container, user } = await mount();
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(POLL.title);
    expect(screen.getByText('1 kann, 1 zur Not')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByText('Passt am besten')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Teilen' })).not.toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();

    expect(await button('Antwort speichern')).toBeDisabled();
    await user.click(await choose('Ja'));
    // The numbers follow at once, before anything is saved.
    expect(screen.getByText('2 können, 1 zur Not')).toBeInTheDocument();
    expect(screen.getByText('1 von 2 beantwortet')).toBeInTheDocument();
    await user.click(await button('Antwort speichern'));
    const nameField = screen.getByRole('textbox', { name: /Dein Name/ });
    expect(nameField).toHaveFocus();
    expect(sent).toEqual([]);
    await user.type(nameField, ' Gast ');
    await user.click(await button('Antwort speichern'));
    await waitFor(() =>
      expect(sent).toEqual([
        {
          method: 'PUT',
          path: `/shared/${TOKEN}/answer`,
          body: { name: 'Gast', votes: { [EVENING]: 'yes' } },
        },
      ])
    );
  });

  it('shows people with an account who can, and nothing to manage', async () => {
    poll = { ...ACCOUNT_VIEW, myAnswer: { name: 'Ich', votes: { [EVENING]: 'maybe' } } };
    const { user } = await mount();
    expect(await choose('Zur Not')).toBeChecked();
    expect(screen.getByRole('rowheader', { name: 'Freda' })).toBeInTheDocument();
    expect(screen.getByText('Gespeichert')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /festlegen/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();

    // Clicking the chosen answer again takes it back; the last one cannot be saved empty.
    await user.click(await choose('Zur Not'));
    expect(await button('Antwort speichern')).toBeDisabled();
    expect(await button('Antwort zurückziehen')).toBeEnabled();
  });

  it('says that the table goes on, and moves it by whole dates', async () => {
    // jsdom has no layout: a box of 700 px around a table of 1000 px.
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(700);
    vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockReturnValue(1000);
    const scrollBy = vi.fn();
    Element.prototype.scrollBy = scrollBy;
    poll = ACCOUNT_VIEW;
    const { container, user } = await mount();
    const box = await screen.findByRole('region', { name: 'Antworten' });
    fireEvent.scroll(box);
    const forward = await button('Weitere Termine zeigen');
    expect(screen.getByText(/^2 Termine, /)).toBeInTheDocument();
    expect(await button('Frühere Termine zeigen')).toHaveAttribute('aria-disabled', 'true');
    expect(await axe(container)).toHaveNoViolations();
    await user.click(forward);
    expect(scrollBy).toHaveBeenCalledWith(expect.objectContaining({ left: 450 }));

    box.scrollLeft = 300;
    fireEvent.scroll(box);
    expect(forward).toHaveAttribute('aria-disabled', 'true');
    expect(await button('Frühere Termine zeigen')).toHaveAttribute('aria-disabled', 'false');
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
    await user.click(await choose('Ja'));
    await user.click(await button('Antwort speichern'));
    expect(await screen.findByText(/nimmt keine Antworten mehr an/)).toBeInTheDocument();
    expect(await choose('Ja')).toBeChecked();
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
    await user.click(await choose('Ja'));
    const [, other] = screen.getAllByRole('radiogroup', { name: /^Deine Antwort für/ });
    await user.click(within(other).getByRole('radio', { name: 'Nein' }));
    await user.click(await button('Antwort speichern'));
    await waitFor(() =>
      expect(screen.queryByRole('radiogroup', { name: EVENING_LABEL })).not.toBeInTheDocument()
    );
    await user.click(await button('Antwort speichern'));
    await waitFor(() => expect(sent[0]?.body).toEqual({ votes: { [WHOLE_DAY]: 'no' } }));
  });

  it('lets the owner fix a date after asking, and remove an answer', async () => {
    const { container, user } = await mount();
    expect(
      await screen.findByRole('columnheader', { name: /Passt am besten.*18:00/ })
    ).toBeVisible();
    // The owner's page has no bar until the owner changes an answer.
    expect(screen.queryByRole('button', { name: 'Antwort speichern' })).not.toBeInTheDocument();
    await user.click(await button(/18:00.* festlegen/));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent(/bekommen eine Nachricht/);
    await user.click(within(dialog).getByRole('button', { name: 'Festlegen' }));
    await waitFor(() =>
      expect(sent).toEqual([
        { method: 'PUT', path: `/${POLL_ID}/decision`, body: { optionId: EVENING } },
      ])
    );
    expect(await axe(container)).toHaveNoViolations();

    sent = [];
    await user.click(await button('Mehr'));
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

  it('gives the owner result and answer in turn on a narrow screen', async () => {
    resize(390);
    const { container, user } = await mount();
    expect(await screen.findByText('Tarik')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: 'Ja' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Meine Antwort' }));
    await user.click(await choose('Ja'));
    expect(await button('Antwort speichern')).toBeEnabled();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('shows the fixed date, saves it as a calendar file and takes no more answers', async () => {
    poll = { ...ACCOUNT_VIEW, status: 'decided' };
    poll.options = poll.options.map((o) => ({ ...o, isChosen: o.id === EVENING }));
    const { user } = await mount();
    const decision = await screen.findByRole('region', { name: 'Termin steht' });
    expect(decision).toHaveTextContent(/10\. Januar 2099.*2 von 2 können, 1 davon zur Not/);
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Wieder öffnen' })).not.toBeInTheDocument();
    await user.click(await button('In Kalender speichern'));
    const [blob, name] = downloadBlob.mock.calls[0];
    expect(name).toBe('termin.ics');
    expect(await blob.text()).toContain('SUMMARY:Vorstand im Januar');
  });

  it('opens the share dialog for a new poll', async () => {
    const { user } = await mount(`/termine/${TOKEN}?teilen=1`);
    const dialog = await screen.findByRole('dialog', { name: 'Terminumfrage teilen' });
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
    await user.click(await screen.findByRole('menuitem', { name: 'Terminumfrage' }));
    expect(screen.getByTestId('path')).toHaveTextContent('/meetings/termine/neu');
  });

  it('does not look empty when it could not be loaded', async () => {
    server.use(http.get(API, () => HttpResponse.json({}, { status: 500 })));
    await mount('/meetings/termine');
    expect(await button('Nochmal versuchen')).toBeInTheDocument();
    expect(screen.queryByText(/Noch keine Terminumfragen/)).not.toBeInTheDocument();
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
    expect(screen.getByText('Gib der Terminumfrage einen Titel.')).toBeInTheDocument();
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
