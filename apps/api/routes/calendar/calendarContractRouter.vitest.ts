/**
 * HTTP-level tests for the project calendar route: a real Express app and the
 * real slug resolver over a mocked Postgres; the view itself is mocked.
 */
import { createServer, type Server } from 'node:http';
import { type AddressInfo } from 'node:net';

import { type CalendarView } from '@gruenerator/contracts';
import express from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const PROJECT = '8be989c3-4d25-4c60-a1a8-8b3d32537497';

const loadProjectCalendarView = vi.fn();
const loadCalendarView = vi.fn();
vi.mock('../../services/calendar/projectCalendarView.js', () => ({ loadProjectCalendarView }));
vi.mock('../../services/calendar/calendarView.js', () => ({ loadCalendarView }));

const queryOne = vi.fn();
vi.mock('../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({ queryOne, ensureInitialized: async () => {} }),
}));

const { mountCalendarContractRouter } = await import('./calendarContractRouter.js');

let server: Server;
let baseUrl = '';

beforeAll(async () => {
  const app = express();
  app.use((req, _res, next) => {
    (req as unknown as { user: { id: string } }).user = { id: 'user-1' };
    next();
  });
  mountCalendarContractRouter(app);
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) =>
    server.close((err) => (err ? reject(err) : resolve()))
  );
});

const view: CalendarView = {
  entries: [],
  unavailable: ['card'],
  connected: null,
  subscriptions: [],
};

beforeEach(() => {
  queryOne.mockReset().mockResolvedValue({ id: PROJECT });
  loadProjectCalendarView.mockReset().mockResolvedValue(view);
  loadCalendarView.mockReset().mockResolvedValue(view);
});

async function get(ref: string) {
  const res = await fetch(`${baseUrl}/api/calendar/projects/${ref}?from=2027-01-11&to=2027-01-18`);
  return { status: res.status, cache: res.headers.get('cache-control'), body: await res.json() };
}

describe('GET /api/calendar/projects/:groupId', () => {
  it.each(['fraktion-Ab3xK9', PROJECT])('loads the project named by %s', async (ref) => {
    expect(await get(ref)).toEqual({ status: 200, cache: 'no-store', body: view });
    expect(loadProjectCalendarView).toHaveBeenCalledWith({
      userId: 'user-1',
      groupId: PROJECT,
      from: '2027-01-11',
      to: '2027-01-18',
    });
  });

  it('answers a foreign project like an unknown one', async () => {
    const notFound = {
      status: 404,
      cache: 'no-store',
      body: { error: 'Projekt nicht gefunden.' },
    };

    loadProjectCalendarView.mockResolvedValue(null);
    expect(await get(PROJECT)).toEqual(notFound);

    loadProjectCalendarView.mockClear();
    queryOne.mockResolvedValue(null);
    expect(await get('fraktion-Zz9zZ9')).toEqual(notFound);
    expect(loadProjectCalendarView).not.toHaveBeenCalled();
  });
});

describe('the range of a page', () => {
  const paths = [
    ['/api/calendar', loadCalendarView],
    [`/api/calendar/projects/${PROJECT}`, loadProjectCalendarView],
  ] as const;
  const load = (path: string, to: string) => fetch(`${baseUrl}${path}?from=2027-01-01&to=${to}`);

  it.each(paths)('asks %s for more appointments only above 42 days', async (path, loader) => {
    // 42 days.
    expect((await load(path, '2027-02-12')).status).toBe(200);
    expect(loader.mock.lastCall?.[0]).not.toHaveProperty('maxEvents');
    // 43 days.
    expect((await load(path, '2027-02-13')).status).toBe(200);
    expect(loader.mock.lastCall?.[0]).toMatchObject({ maxEvents: 5000 });
  });

  it.each(paths)('refuses more than a year of %s', async (path, loader) => {
    // 379 days.
    expect((await load(path, '2028-01-15')).status).toBe(400);
    expect(loader).not.toHaveBeenCalled();
  });
});
