import { type Server } from 'node:http';
import { type AddressInfo } from 'node:net';

import { type SchedulePoll } from '@gruenerator/contracts';
import express, { type Request } from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const service = vi.hoisted(() => ({
  answerPoll: vi.fn(),
  createPoll: vi.fn(),
  decidePoll: vi.fn(),
  listPolls: vi.fn(),
  openPoll: vi.fn(),
  removeAnswerOf: vi.fn(),
  trashPoll: vi.fn(),
  updatePoll: vi.fn(),
  withdrawAnswer: vi.fn(),
}));
vi.mock('../../services/schedulePolls/pollService.js', () => service);
const matchPollCalendar = vi.hoisted(() => vi.fn());
const hasEarlyAccess = vi.hoisted(() => vi.fn());
vi.mock('../../services/earlyAccess/earlyAccess.js', () => ({ hasEarlyAccess }));
vi.mock('../../services/schedulePolls/pollCalendar.js', () => ({ matchPollCalendar }));
const product = vi.hoisted(() => ({ apiPrefixes: null as string[] | null }));
vi.mock('../../config/product.js', () => ({ CURRENT_PRODUCT: product }));

const { PollError } = await import('../../services/schedulePolls/pollError.js');
const { pollAccess } = await import('../../services/schedulePolls/pollAccess.js');
const { mountPublicSchedulePollsContractRouter } =
  await import('./publicSchedulePollsContractRouter.js');
const { mountSchedulePollsContractRouter } = await import('./schedulePollsContractRouter.js');

const TOKEN = 'a'.repeat(32);
const SECRET = 'b'.repeat(64);
const ID = '11111111-1111-4111-8111-111111111111';
const SHARED = `/api/schedule-polls/shared/${TOKEN}`;
const poll = { title: 'Vorstand', deletedAfter: '2099-01-01' } as SchedulePoll;
const votes = { [ID]: 'yes' };

let server: Server | null = null;
afterEach(() => {
  server?.close();
  server = null;
});

interface Answer {
  status: number;
  cookie: string | null;
  body: { code?: string };
  cacheControl: string | null;
}

/** One request as this person; null is a guest. */
async function send(
  userId: string | null,
  method: string,
  path: string,
  { body, cookie }: { body?: unknown; cookie?: string } = {}
): Promise<Answer> {
  const app = express();
  app.use(express.json());
  app.use((req: Request, _res, next) => {
    if (userId) (req as { user?: unknown }).user = { id: userId };
    next();
  });
  mountPublicSchedulePollsContractRouter(app);
  // As in routes.ts, where the whole prefix sits behind requireAuth.
  app.use('/api/schedule-polls', (req, res, next) => {
    if ((req as { user?: unknown }).user) next();
    else res.status(401).json({});
  });
  mountSchedulePollsContractRouter(app);
  server?.close();
  const listening = app.listen(0, '127.0.0.1');
  server = listening;
  await new Promise((resolve) => listening.once('listening', resolve));
  const { port } = listening.address() as AddressInfo;
  const res = await fetch(`http://127.0.0.1:${port}${path}`, {
    method,
    headers: {
      ...(body !== undefined && { 'content-type': 'application/json' }),
      ...(cookie && { cookie }),
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  return {
    status: res.status,
    cookie: res.headers.getSetCookie()[0] ?? null,
    body: (await res.json()) as Answer['body'],
    cacheControl: res.headers.get('cache-control'),
  };
}

beforeEach(() => vi.resetAllMocks());

describe('pollAccess', () => {
  it.each([
    ['owner', 'account', 'owner'],
    ['owner', 'public', 'owner'],
    ['anna', 'account', 'account'],
    ['anna', 'public', 'account'],
    [null, 'account', 'login_required'],
    [null, 'public', 'guest'],
  ] as const)('%s on a poll for „%s“ is %s', (userId, link_access, expected) => {
    expect(pollAccess({ user_id: 'owner', link_access }, userId)).toBe(expected);
  });

  it('knows no poll without a row, whoever asks', () => {
    expect([pollAccess(null, 'anna'), pollAccess(null, null)]).toEqual(['not_found', 'not_found']);
  });
});

describe('the shared link', () => {
  it('passes the person, or the guest’s secret, never both', async () => {
    service.openPoll.mockResolvedValue(poll);
    const cookie = `other=1; gruenerator_poll_answer=${SECRET}`;
    expect((await send(null, 'GET', SHARED, { cookie })).status).toBe(200);
    expect((await send('anna', 'GET', SHARED, { cookie })).status).toBe(200);
    expect(service.openPoll.mock.calls).toEqual([
      [TOKEN, { userId: null, guestSecret: SECRET }],
      [TOKEN, { userId: 'anna', guestSecret: null }],
    ]);
  });

  it('ignores a cookie that is no secret', async () => {
    service.openPoll.mockResolvedValue(poll);
    await send(null, 'GET', SHARED, { cookie: 'gruenerator_poll_answer=x' });
    expect(service.openPoll).toHaveBeenCalledWith(TOKEN, { userId: null, guestSecret: null });
  });

  it.each([
    ['LOGIN_REQUIRED', 401],
    ['NOT_FOUND', 404],
  ] as const)('answers %s with %d', async (code, status) => {
    service.openPoll.mockRejectedValue(new PollError(code));
    expect(await send(null, 'GET', SHARED)).toMatchObject({ status, body: { code } });
  });

  it('keeps a guest’s secret in a cookie for this poll only', async () => {
    service.answerPoll.mockResolvedValue({ poll, guestSecret: SECRET });
    const res = await send(null, 'PUT', `${SHARED}/answer`, { body: { name: 'Gast', votes } });
    expect(res.status).toBe(200);
    expect(res.cookie).toContain(`gruenerator_poll_answer=${SECRET}`);
    expect(res.cookie).toContain(`Path=${SHARED};`);
    expect(res.cookie).toMatch(/Max-Age=\d+/);
    expect(res.cookie).toContain('HttpOnly');
    expect(res.cookie).toContain('SameSite=Lax');
    expect(JSON.stringify(res.body)).not.toContain(SECRET);
  });

  it('takes control characters and direction marks out of a name', async () => {
    service.answerPoll.mockResolvedValue({ poll, guestSecret: null });
    const name = 'Mi\u0000ra\u202e ';
    await send(null, 'PUT', `${SHARED}/answer`, { body: { name, votes } });
    expect(service.answerPoll.mock.lastCall?.[2]).toMatchObject({ name: 'Mira' });
  });

  it('sets no cookie for a person with an account', async () => {
    service.answerPoll.mockResolvedValue({ poll, guestSecret: null });
    const res = await send('anna', 'PUT', `${SHARED}/answer`, { body: { votes } });
    expect([res.status, res.cookie]).toEqual([200, null]);
  });

  it('forgets the secret after withdrawing', async () => {
    service.withdrawAnswer.mockResolvedValue(poll);
    const res = await send(null, 'DELETE', `${SHARED}/answer`);
    expect(res.status).toBe(200);
    expect(res.cookie).toMatch(/^gruenerator_poll_answer=;.*Expires=Thu, 01 Jan 1970/);
  });

  it('refuses an answer to a closed poll with 409 and an empty one with 400', async () => {
    service.answerPoll.mockRejectedValue(new PollError('POLL_CLOSED'));
    const answer = (body: unknown) => send('anna', 'PUT', `${SHARED}/answer`, { body });
    expect((await answer({ votes })).status).toBe(409);
    expect((await answer({ votes: {} })).status).toBe(400);
  });
});

describe('managing', () => {
  const create = (options: unknown[]) =>
    send('anna', 'POST', '/api/schedule-polls', { body: { title: 'Vorstand', options } });

  it('fills in what the body leaves out', async () => {
    service.createPoll.mockResolvedValue({ id: ID, shareToken: TOKEN });
    const slot = { day: '2027-01-10', startTime: null, endTime: null };
    expect((await create([slot])).status).toBe(201);
    expect(service.createPoll).toHaveBeenCalledWith('anna', {
      title: 'Vorstand',
      description: null,
      location: null,
      closesOn: null,
      linkAccess: 'account',
      options: [slot],
    });
  });

  it.each([
    ['no dates', []],
    ['a day that does not exist', [{ day: '2027-02-30', startTime: null, endTime: null }]],
    ['an end before the start', [{ day: '2027-01-10', startTime: '18:00', endTime: '17:00' }]],
    ['an end without a start', [{ day: '2027-01-10', startTime: null, endTime: '17:00' }]],
  ])('refuses %s', async (_, options) => {
    expect((await create(options)).status).toBe(400);
    expect(service.createPoll).not.toHaveBeenCalled();
  });

  it.each([
    ['NOT_FOUND', 404],
    ['OPTION_HAS_VOTES', 409],
    ['OPTION_IS_CHOSEN', 409],
  ] as const)('answers a change refused as %s with %d', async (code, status) => {
    service.updatePoll.mockRejectedValue(new PollError(code));
    const res = await send('anna', 'PATCH', `/api/schedule-polls/${ID}`, {
      body: { removeOptionIds: [ID] },
    });
    expect(res).toMatchObject({ status, body: { code } });
  });

  it('decides, reopens, removes an answer and trashes', async () => {
    const root = `/api/schedule-polls/${ID}`;
    const done = [
      await send('anna', 'PUT', `${root}/decision`, { body: { optionId: ID } }),
      await send('anna', 'PUT', `${root}/decision`, { body: { optionId: null } }),
      await send('anna', 'DELETE', `${root}/answers/${ID}`),
      await send('anna', 'DELETE', root),
    ];
    expect(done.map((res) => res.status)).toEqual([200, 200, 200, 200]);
    expect(service.decidePoll.mock.calls).toEqual([
      ['anna', ID, ID],
      ['anna', ID, null],
    ]);
    expect(service.removeAnswerOf).toHaveBeenCalledWith('anna', ID, ID);
    expect(service.trashPoll).toHaveBeenCalledWith('anna', ID);
  });
});

describe('matching my calendar', () => {
  const MATCH = `/api/schedule-polls/match/${TOKEN}`;
  const options = [{ id: ID }];
  const nothing = { options: [], read: [], unreadable: [], hasConnected: false };

  beforeEach(() => {
    service.openPoll.mockResolvedValue({ ...poll, options });
    matchPollCalendar.mockResolvedValue(nothing);
    hasEarlyAccess.mockResolvedValue(false);
  });

  it('refuses without a login', async () => {
    expect((await send(null, 'GET', MATCH)).status).toBe(401);
    expect(matchPollCalendar).not.toHaveBeenCalled();
  });

  it('says how each date fits, and keeps that out of caches', async () => {
    matchPollCalendar.mockResolvedValue({
      options: [{ optionId: ID, fit: 'belegt', events: ['17:00–18:00 „Vorstand“'] }],
      read: ['eigene Termine'],
      unreadable: ['Google Kalender'],
      hasConnected: true,
    });
    hasEarlyAccess.mockResolvedValue(true);
    const res = await send('anna', 'GET', MATCH);
    expect(res).toMatchObject({ status: 200, cacheControl: 'no-store' });
    expect(res.body).toEqual({
      options: [{ optionId: ID, fit: 'busy', events: ['17:00–18:00 „Vorstand“'] }],
      read: ['eigene Termine'],
      unreadable: ['Google Kalender'],
    });
    expect(service.openPoll).toHaveBeenCalledWith(TOKEN, { userId: 'anna', guestSecret: null });
    expect(matchPollCalendar).toHaveBeenCalledWith(
      'anna',
      { token: TOKEN, options },
      { withOwn: true }
    );
  });

  it('leaves own appointments out for who may not use the calendar', async () => {
    expect((await send('anna', 'GET', MATCH)).status).toBe(200);
    expect(matchPollCalendar).toHaveBeenCalledWith(
      'anna',
      { token: TOKEN, options },
      { withOwn: false }
    );
  });

  it('answers empty when no calendar exists', async () => {
    const res = await send('anna', 'GET', MATCH);
    expect(res.body).toEqual({ options: [], read: [], unreadable: [] });
  });

  it('reads no calendar in a product without calendars', async () => {
    product.apiPrefixes = ['/api/schedule-polls'];
    try {
      expect((await send('anna', 'GET', MATCH)).status).toBe(404);
      expect(matchPollCalendar).not.toHaveBeenCalled();
    } finally {
      product.apiPrefixes = null;
    }
  });

  it('knows no calendar for a poll that does not exist', async () => {
    service.openPoll.mockRejectedValue(new PollError('NOT_FOUND'));
    expect((await send('anna', 'GET', MATCH)).status).toBe(404);
    expect(matchPollCalendar).not.toHaveBeenCalled();
  });
});
