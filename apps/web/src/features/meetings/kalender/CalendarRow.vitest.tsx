import { type CalendarEntry, type CalendarView } from '@gruenerator/contracts';
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { act } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { server } from '../../../test/msw-server';
import { axe, renderWithProviders, screen } from '../../../test-utils';
import MeetingsPage from '../MeetingsPage';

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
});

const view = (over: Partial<CalendarView> = {}): CalendarView => ({
  entries: [],
  unavailable: [],
  connected: [],
  ...over,
});

const respond = (body: CalendarView) => server.use(http.get(API, () => HttpResponse.json(body)));

/** Only the calendar is asked: every other request fails the run. */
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
  // Saturday, 10:00 in Berlin.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-26T09:00:00.000Z') });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('the tab „Kalender“', () => {
  it('lists the own calendar with a link and asks for today and the 30 days after', async () => {
    const asked: string[] = [];
    server.use(
      http.get(API, ({ request }) => {
        asked.push(new URL(request.url).search);
        return HttpResponse.json(view());
      })
    );
    await mount();

    expect(await screen.findByText('Keine Termine in den nächsten 30 Tagen')).toBeVisible();
    expect(row()).toHaveAttribute('href', '/meetings/kalender/mein');
    expect(screen.getByRole('link', { name: 'Kalender' })).toHaveAttribute('aria-current', 'page');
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
    server.use(http.get(API, () => HttpResponse.json({ error: 'kaputt' }, { status: 500 })));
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
