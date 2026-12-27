import express from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { parseIcs } from '../../services/calendar/ics/parseIcs.js';
import { redactLinkTokens } from '../../utils/redactLinkTokens.js';

import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

const repo = vi.hoisted(() => ({
  findFeedByHash: vi.fn(),
  getFeed: vi.fn(),
  upsertFeed: vi.fn(),
  deleteFeed: vi.fn(),
  getProjectName: vi.fn(),
}));
const project = vi.hoisted(() => ({ isActiveMember: vi.fn(), loadProjectCalendarView: vi.fn() }));
const resolveGroupId = vi.hoisted(() => vi.fn());
const readEventDetails = vi.hoisted(() => vi.fn());
const hasEarlyAccess = vi.hoisted(() => vi.fn());
const loadCalendarView = vi.hoisted(() => vi.fn());
const log = vi.hoisted(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }));

vi.mock('../../services/calendar/ics/feedRepository.js', () => repo);
vi.mock('../../services/calendar/events/eventRepository.js', () => ({ readEventDetails }));
vi.mock('../../services/calendar/calendarView.js', () => ({ loadCalendarView }));
vi.mock('../../services/calendar/projectCalendarView.js', () => project);
vi.mock('../../services/calendar/events/eventAccess.js', () => project);
vi.mock('../../services/earlyAccess/earlyAccess.js', () => ({ hasEarlyAccess }));
vi.mock('../../services/groups/resolveGroupId.js', () => ({ resolveGroupId }));
vi.mock('../../config/env.js', () => ({
  env: { BASE_URL: 'https://gruenerator.eu/', SESSION_SECRET: 'test' },
}));
vi.mock('../../utils/logger.js', () => ({ createLogger: () => log }));

const { calendarFeedRouter } = await import('./calendarFeedRouter.js');
const { buildCalendarFile, createFeed, findFeed, removeFeed } =
  await import('../../services/calendar/ics/calendarFeed.js');

const app = express().use('/api/calendar/feed', calendarFeedRouter, (_req, res) => {
  res.sendStatus(418);
});
const TOKEN = 'a'.repeat(43);
let server: Server;
let origin: string;
beforeAll(async () => {
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise((resolve) => server.close(resolve)));

const call = async (path: string, method = 'GET') => {
  const response = await fetch(`${origin}/api/calendar/feed${path}`, { method });
  return {
    status: response.status,
    headers: Object.fromEntries(response.headers),
    text: await response.text(),
  };
};
const get = (path = `/${TOKEN}.ics`) => call(path);
const entry = (source: string, title: string) => ({
  id: `${source}:1`,
  source,
  title,
  allDay: false,
  start: '2027-01-12T17:00:00.000Z',
  end: '2027-01-12T18:00:00.000Z',
  path: '/termine/x',
  calendarId: null,
  editable: false,
});
const view = (unavailable: string[] = []) => ({
  entries: [entry('poll', 'Vorstand'), entry('recording', 'Aufnahme')],
  unavailable,
  connected: null,
  subscriptions: [],
});
const feed = (over = {}) => ({
  user_id: 'u1',
  group_id: null,
  sources: ['poll', 'card'],
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  readEventDetails.mockResolvedValue(new Map());
  repo.findFeedByHash.mockResolvedValue(feed());
  hasEarlyAccess.mockResolvedValue(true);
  project.isActiveMember.mockResolvedValue(true);
  project.loadProjectCalendarView.mockResolvedValue(view());
  resolveGroupId.mockImplementation(async (ref: string) => (ref === 'weg' ? null : 'g1'));
  loadCalendarView.mockResolvedValue(view());
  repo.getProjectName.mockResolvedValue('Fraktion');
});

describe('GET /api/calendar/feed/<token>.ics', () => {
  it('serves the chosen kinds of the own calendar, never external ones', async () => {
    const response = await get();
    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toBe('text/calendar; charset=utf-8');
    expect(response.headers['x-robots-tag']).toBe('noindex, nofollow');
    expect(response.headers['cache-control']).toContain('private');
    expect(loadCalendarView).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'u1', external: false })
    );
    const read = parseIcs(response.text, {
      from: new Date('2027-01-11T00:00:00Z'),
      to: new Date('2027-01-18T00:00:00Z'),
    });
    expect(read.entries).toMatchObject([
      { title: 'Vorstand', start: '2027-01-12T17:00:00.000Z', end: '2027-01-12T18:00:00.000Z' },
    ]);
    expect(repo.findFeedByHash.mock.calls[0][0]).toMatch(/^[a-f0-9]{64}$/);
  });

  it.each([
    ['an unknown, renewed or turned off token', null, true],
    ['a person whose access to the calendar was taken back', feed(), false],
  ])('answers 404 for %s', async (_name, found, access) => {
    repo.findFeedByHash.mockResolvedValue(found);
    hasEarlyAccess.mockResolvedValue(access);
    expect((await get()).status).toBe(404);
    expect(loadCalendarView).not.toHaveBeenCalled();
  });

  it('serves a project calendar from the project view only', async () => {
    repo.findFeedByHash.mockResolvedValue(feed({ group_id: 'g1' }));
    expect((await get()).status).toBe(200);
    expect(project.loadProjectCalendarView).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'u1', groupId: 'g1' })
    );
    expect(loadCalendarView).not.toHaveBeenCalled();
    project.loadProjectCalendarView.mockResolvedValue(view(['card']));
    expect((await get()).status).toBe(503);
  });

  it('answers 404 after leaving the project', async () => {
    repo.findFeedByHash.mockResolvedValue(feed({ group_id: 'g1' }));
    project.loadProjectCalendarView.mockResolvedValue(null);
    expect((await get()).status).toBe(404);
  });

  it('answers 503 when a chosen source is missing, not when another one is', async () => {
    loadCalendarView.mockResolvedValue(view(['card']));
    expect((await get()).status).toBe(503);
    loadCalendarView.mockResolvedValue(view(['recording']));
    expect((await get()).status).toBe(200);
  });

  it('never logs the token, also when reading fails', async () => {
    repo.findFeedByHash.mockRejectedValue(new Error('db down'));
    expect((await get()).status).toBe(503);
    expect(JSON.stringify(log.warn.mock.calls)).not.toContain(TOKEN);
    expect(redactLinkTokens(`GET /api/calendar/feed/${TOKEN}.ics`)).toBe(
      'GET /api/calendar/feed/[token].ics'
    );
  });

  it('leaves the bare path to the signed-in routes and knows nothing else', async () => {
    expect((await get('?calendar=mine')).status).toBe(418);
    expect((await get('/%zz')).status).toBe(404);
    expect((await call(`/${TOKEN}.ics`, 'POST')).status).toBe(404);
  });
});

describe('the written calendar', () => {
  it('is named after what it holds, a project name escaped', async () => {
    expect((await get()).text).toContain('X-WR-CALNAME:Grünerator: Mein Kalender\r\n');
    repo.findFeedByHash.mockResolvedValue(feed({ group_id: 'g1' }));
    repo.getProjectName.mockResolvedValue('Rat, Kreis\r\nATTACH:x');
    const { text } = await get();
    expect(text).toContain('X-WR-CALNAME:Grünerator: Rat\\, Kreis\\nATTACH:x\r\n');
    expect(text).not.toMatch(/^ATTACH/m);
  });

  it('leaves recordings out of the file unless they are asked for', async () => {
    const file = await buildCalendarFile('u1', 'mine');
    expect(file).toHaveProperty('ics', expect.not.stringContaining('Aufnahme'));
    const all = await buildCalendarFile('u1', 'mine', ['recording', 'poll']);
    expect(all).toHaveProperty('ics', expect.stringContaining('Aufnahme'));
  });

  it('leaves appointments out of a feed stored without them', async () => {
    loadCalendarView.mockResolvedValue({
      ...view(),
      entries: [entry('poll', 'Vorstand'), entry('event', 'Sitzung')],
    });
    const { text } = await get();
    expect(text).toContain('Vorstand');
    expect(text).not.toContain('Sitzung');
  });

  it('answers 503, not an error, when the notes cannot be read', async () => {
    loadCalendarView.mockResolvedValue({ ...view(), entries: [entry('event', 'Sitzung')] });
    readEventDetails.mockRejectedValue(new Error('db down'));
    expect(await buildCalendarFile('u1', 'mine')).toMatchObject({ status: 503 });
  });

  it('writes an appointment into the file without being asked for it', async () => {
    loadCalendarView.mockResolvedValue({ ...view(), entries: [entry('event', 'Sitzung')] });
    readEventDetails.mockResolvedValue(
      new Map([
        ['event:1', { location: 'Saal', description: null, modified: '2027-01-01T00:00:00.000Z' }],
      ])
    );
    const file = await buildCalendarFile('u1', 'mine');
    expect(file).toHaveProperty('ics', expect.stringContaining('SUMMARY:Sitzung\r\n'));
  });

  it('holds appointments without being asked for them', async () => {
    loadCalendarView.mockResolvedValue(view(['event']));
    expect(await buildCalendarFile('u1', 'mine')).toMatchObject({ status: 503 });
  });
});

describe('managing the link', () => {
  it('stores a new token hashed and encrypted and can show it again', async () => {
    const created = await createFeed('u1', 'mine', ['card', 'poll', 'poll']);
    if ('error' in created) throw new Error(created.error);
    expect(created.url).toMatch(
      /^https:\/\/gruenerator\.eu\/api\/calendar\/feed\/[A-Za-z0-9_-]{43}\.ics$/
    );
    expect(created.sources).toEqual(['poll', 'card']);
    const [, stored] = repo.upsertFeed.mock.calls[0];
    const token = created.url.slice(-47, -4);
    expect(JSON.stringify(stored)).not.toContain(token);
    repo.getFeed.mockResolvedValue(stored);
    expect(await findFeed('u1', 'mine')).toEqual(created);
  });

  it('takes a project by slug and only from its members', async () => {
    expect(await createFeed('u1', 'fraktion-Ab3xK9', ['poll'])).toHaveProperty('url');
    expect(repo.upsertFeed.mock.calls[0][0]).toEqual({ userId: 'u1', groupId: 'g1' });
    project.isActiveMember.mockResolvedValue(false);
    expect(await createFeed('u1', 'g1', ['poll'])).toMatchObject({ status: 404 });
    expect(repo.upsertFeed).toHaveBeenCalledOnce();
  });

  it('never takes an unknown project for the own calendar', async () => {
    expect(await createFeed('u1', 'weg', ['poll'])).toMatchObject({ status: 404 });
    expect(await buildCalendarFile('u1', 'weg')).toMatchObject({ status: 404 });
    expect(await findFeed('u1', 'weg')).toBeNull();
    await removeFeed('u1', 'weg');
    expect(repo.deleteFeed).not.toHaveBeenCalled();
    expect(repo.upsertFeed).not.toHaveBeenCalled();
    expect(loadCalendarView).not.toHaveBeenCalled();
  });
});
