import { type CalendarEntry, type CalendarView } from '@gruenerator/contracts';
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { act, waitFor, within } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { server } from '../../../test/msw-server';
import { axe, renderWithProviders, screen } from '../../../test-utils';

import CalendarPage from './CalendarPage';
import { useCalendarStore } from './calendarStore';
import { calendarGet, projectsAre } from './testProjects';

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

const box = (name: string | RegExp) => screen.getByRole('checkbox', { name });
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)));

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});

beforeEach(() => {
  useCalendarStore.setState({ hidden: [], projects: [] });
  localStorage.clear();
  window.innerWidth = 1024;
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

  it('keeps the colour of a calendar by its id', async () => {
    respond(view());
    const first = await mount();
    const colour = () => box('Verein').style.getPropertyValue('--calendar');
    await screen.findByText('Kreistag');
    const before = colour();
    expect(before).toMatch(/--calendar-subscription-\d/);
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
    useCalendarStore.setState({ hidden: ['recording', 'poll', 'card'] });
    respond(view());
    const { user } = await mount();
    await screen.findByText('Kreistag');
    expect(screen.queryByText('Alle Kalender sind ausgeblendet.')).not.toBeInTheDocument();

    await user.click(box('Kreis'));
    await user.click(box('Verein'));
    expect(await screen.findByText('Alle Kalender sind ausgeblendet.')).toBeVisible();
  });

  it('are listed above the calendar on a phone', async () => {
    window.innerWidth = 375;
    respond(view());
    await mount();

    const selection = screen.getByRole('group', { name: 'Kalenderauswahl' });
    expect(await within(selection).findByRole('checkbox', { name: 'Kreis' })).toBeChecked();
  });

  it('has no accessibility violations', async () => {
    respond(view({ unavailable: ['subscription'] }));
    const { container } = await mount();
    await screen.findByText('Kreistag');

    expect(await axe(container)).toHaveNoViolations();
  });
});
