import { SCHEDULE_POLL_COPY } from '@gruenerator/contracts';
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import {
  HOST_CAPABILITIES_GLOBAL,
  HOST_CAPABILITY_EDITOR_CHROME,
  HOST_CAPABILITY_PAGE_SEARCH,
  HOST_CAPABILITY_REQUEST_CLOSE,
} from '@gruenerator/shared/platform';
import { ConfirmDialogProvider } from '@gruenerator/ui';
import { http, HttpResponse } from 'msw';
import { Route, Routes } from 'react-router-dom';
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';

import { server } from '../../test/msw-server';
import { act, renderWithProviders, screen, waitFor } from '../../test-utils';

import MeetingPage from './MeetingPage';
import MeetingReviewPage from './MeetingReviewPage';
import EditPollPage from './termine/EditPollPage';
import PollPage from './termine/PollPage';
import { ACCOUNT_VIEW, POLL, TOKEN } from './termine/testPoll';
import { MEETING } from './testMeeting';

const postMessage = vi.fn();
const sent = () => postMessage.mock.calls.map(([data]): unknown => JSON.parse(data as string));

vi.mock('../../components/common/LoginRequired/withAuthRequired', () => ({
  default: (Component: unknown) => Component,
}));
vi.mock('../../utils/platform', async (original) => ({
  ...(await original<object>()),
  isEmbedded: () => true,
}));
const fromHost = (message: unknown) =>
  act(() => {
    window.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(message) }));
  });
const mount = (route: string) =>
  renderWithProviders(
    <ConfirmDialogProvider>
      <Routes>
        <Route path="/meetings/:slug" element={<MeetingPage />} />
        <Route path="/meetings/:slug/pruefen" element={<MeetingReviewPage />} />
        <Route path="/termine/:token" element={<PollPage />} />
        <Route path="/termine/:token/bearbeiten" element={<EditPollPage />} />
      </Routes>
    </ConfirmDialogProvider>,
    { route }
  );

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});

beforeEach(() => {
  postMessage.mockClear();
  Object.assign(window, {
    ReactNativeWebView: { postMessage },
    [HOST_CAPABILITIES_GLOBAL]: [
      HOST_CAPABILITY_REQUEST_CLOSE,
      HOST_CAPABILITY_EDITOR_CHROME,
      HOST_CAPABILITY_PAGE_SEARCH,
    ],
  });
  server.use(
    http.get('http://localhost/api/meetings/abcd23', () => HttpResponse.json(MEETING)),
    http.delete(`http://localhost/api/meetings/${MEETING.id}`, () =>
      HttpResponse.json({ success: true })
    )
  );
});

it('puts title, menu and search of a meeting into the bar of the app', async () => {
  mount('/meetings/abcd23');
  await waitFor(() =>
    expect(sent()).toContainEqual(
      expect.objectContaining({ type: 'EDITOR_STATE', title: MEETING.title, canSearch: true })
    )
  );
  expect(screen.queryByRole('button', { name: 'Mehr' })).not.toBeInTheDocument();
  expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
  expect(screen.queryByRole('link', { name: /Zurück/ })).not.toBeInTheDocument();
});

it('closes after deleting from the menu of the app', async () => {
  const { user } = mount('/meetings/abcd23');
  await screen.findByRole('heading', { level: 1 });
  fromHost({ type: 'EDITOR_ACTION', id: 'Löschen' });
  await user.click(await screen.findByRole('button', { name: 'Löschen' }));
  await waitFor(() => expect(sent()).toContainEqual({ type: 'CLOSE' }));
});

it('leaves its own way back out of the review', async () => {
  mount('/meetings/abcd23/pruefen');
  await screen.findByRole('textbox', { name: 'Titel' });
  expect(screen.queryByRole('link', { name: 'Zurück zum Meeting' })).not.toBeInTheDocument();
});

it('saves the last change before the app closes the review', async () => {
  let saved: unknown = null;
  server.use(
    http.patch(`http://localhost/api/meetings/${MEETING.id}`, async ({ request }) => {
      expect(sent()).not.toContainEqual({ type: 'CLOSE' });
      saved = await request.json();
      return HttpResponse.json({ success: true });
    })
  );
  const { user } = mount('/meetings/abcd23/pruefen');
  await user.type(await screen.findByRole('textbox', { name: 'Titel' }), ' neu');
  fromHost({ type: 'REQUEST_CLOSE' });
  await waitFor(() => expect(sent()).toContainEqual({ type: 'CLOSE' }));
  expect(saved).toEqual({ title: 'Fraktionssitzung neu' });
});

const servePoll = (poll: typeof POLL) =>
  server.use(
    http.get(`http://localhost/api/schedule-polls/shared/${TOKEN}`, () => HttpResponse.json(poll))
  );
const lastBar = () =>
  sent()
    .filter((message) => (message as { type: string }).type === 'EDITOR_STATE')
    .at(-1);

it('puts title, share and menu of a Terminumfrage into the bar of the app', async () => {
  servePoll(POLL);
  mount(`/termine/${TOKEN}`);
  await waitFor(() =>
    expect(lastBar()).toMatchObject({
      title: POLL.title,
      canShare: true,
      actions: [
        { id: 'Bearbeiten' },
        { id: 'Antworten verwalten' },
        { id: 'Löschen', destructive: true },
      ],
    })
  );
  expect(screen.queryByRole('button', { name: 'Teilen' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Mehr' })).not.toBeInTheDocument();
});

it('gives who only answers the title and nothing to do', async () => {
  servePoll(ACCOUNT_VIEW);
  mount(`/termine/${TOKEN}`);
  await waitFor(() =>
    expect(lastBar()).toMatchObject({ title: POLL.title, canShare: false, actions: [] })
  );
});

it('goes from editing back to the poll it was opened from, without closing', async () => {
  servePoll(POLL);
  mount(`/termine/${TOKEN}`);
  await waitFor(() => expect(lastBar()).toMatchObject({ title: POLL.title }));
  fromHost({ type: 'EDITOR_ACTION', id: 'Bearbeiten' });
  await screen.findByRole('button', { name: 'Speichern' });
  expect(lastBar()).toMatchObject({ title: `${SCHEDULE_POLL_COPY.name} bearbeiten` });
  expect(screen.queryByRole('link', { name: 'Zurück zur Umfrage' })).not.toBeInTheDocument();
  fromHost({ type: 'REQUEST_CLOSE' });
  await waitFor(() => expect(lastBar()).toMatchObject({ title: POLL.title }));
  expect(sent()).not.toContainEqual({ type: 'CLOSE' });
});
