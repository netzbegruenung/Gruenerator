import { SCHEDULE_POLL_COPY } from '@gruenerator/contracts';
import { type CalendarEntry, type CalendarView } from '@gruenerator/contracts';
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { WidgetPlacementContext } from '@gruenerator/ui';
import { HttpResponse } from 'msw';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { server } from '../../../../../test/msw-server';
import { axe, renderWithProviders, screen } from '../../../../../test-utils';
import { calendarGet, projectApi, projectView } from '../../../../meetings/kalender/testProjects';

import { ProjectCalendarCard } from './ProjectCalendarCard';

const API = projectApi('p1');

const entry = (title: string, start: string, end: string, allDay = false): CalendarEntry => ({
  id: title,
  source: 'poll',
  title,
  allDay,
  start,
  end,
  path: `/termine/${title}`,
  calendarId: null,
  editable: false,
});

const at = (day: string, title: string) =>
  entry(title, `${day}T17:00:00.000Z`, `${day}T18:00:00.000Z`);

const respond = (body: CalendarView) => server.use(calendarGet(API, () => HttpResponse.json(body)));

const onOpen = vi.fn();

const mount = (placement: 'side' | 'list' = 'side') =>
  renderWithProviders(
    <WidgetPlacementContext value={placement}>
      <ProjectCalendarCard groupId="p1" onOpen={onOpen} />
    </WidgetPlacementContext>
  );

const titles = () => screen.getAllByRole('link').map((link) => link.getAttribute('href'));

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});
beforeEach(() => {
  // Saturday, 10:00 in Berlin.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-26T09:00:00.000Z') });
  onOpen.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
});

const SIX = [
  entry('vorbei', '2026-12-26T07:00:00.000Z', '2026-12-26T08:00:00.000Z'),
  entry('klausur', '2026-12-24', '2026-12-28', true),
  at('2026-12-27', 'fraktion'),
  at('2026-12-28', 'vorstand'),
  at('2026-12-29', 'vier'),
  at('2026-12-30', 'fuenf'),
  at('2026-12-31', 'sechs'),
];

describe('the widget „Kalender“', () => {
  it('asks for today and six weeks and links the next five with day and time', async () => {
    const asked: string[] = [];
    server.use(
      calendarGet(API, ({ request }) => {
        asked.push(new URL(request.url).search);
        return HttpResponse.json(projectView(SIX));
      })
    );
    const { user } = mount();

    expect(
      await screen.findByRole('link', {
        name: new RegExp(`Heute.*Ganztägig.*${SCHEDULE_POLL_COPY.name}:\\s*klausur`),
      })
    ).toBeVisible();
    expect(screen.getByRole('link', { name: /Morgen.*18:00–19:00.*fraktion/ })).toBeVisible();
    expect(screen.getByRole('link', { name: /Mo, 28\. Dez.*vorstand/ })).toBeVisible();
    expect(titles()).toEqual(
      ['klausur', 'fraktion', 'vorstand', 'vier', 'fuenf'].map((t) => `/termine/${t}`)
    );
    expect(asked).toEqual(['?from=2026-12-26&to=2027-02-06']);

    await user.click(screen.getByRole('button', { name: 'Kalender' }));
    expect(onOpen).toHaveBeenCalled();
  });

  it('says that nothing is coming up', async () => {
    respond(projectView([SIX[0]!]));
    mount();

    expect(await screen.findByText('Keine Termine in den nächsten sechs Wochen.')).toBeVisible();
  });

  it('names what cannot be read instead of saying that there is nothing', async () => {
    respond(projectView([], ['card']));
    mount();

    expect(
      await screen.findByText(
        'Aufgaben sind gerade nicht vollständig lesbar. Einige fehlen vielleicht.'
      )
    ).toBeVisible();
    expect(screen.queryByText(/Keine Termine/)).not.toBeInTheDocument();
  });

  it('says that the calendar could not be loaded', async () => {
    server.use(calendarGet(API, () => HttpResponse.json({ error: 'kaputt' }, { status: 500 })));
    mount();

    expect(await screen.findByText('Der Kalender konnte nicht geladen werden.')).toBeVisible();
    expect(screen.queryByText(/Keine Termine/)).not.toBeInTheDocument();
  });

  it('shows the next three within the frame of the list on a phone', async () => {
    respond(projectView(SIX));
    const { user } = mount('list');

    await screen.findByRole('link', { name: /klausur/ });
    expect(titles()).toEqual(['klausur', 'fraktion', 'vorstand'].map((t) => `/termine/${t}`));
    await user.click(screen.getByRole('button', { name: 'Kalender' }));
    expect(onOpen).toHaveBeenCalled();
  });

  it('has no accessibility violations', async () => {
    respond(projectView(SIX, ['card']));
    const { container } = mount();
    await screen.findByRole('link', { name: /klausur/ });

    expect(await axe(container)).toHaveNoViolations();
  });
});
