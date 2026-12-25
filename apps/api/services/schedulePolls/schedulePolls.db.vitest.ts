/**
 * The rules of the Terminumfragen against a real Postgres: they live in SQL and
 * in row locks. Runs only with `MIGRATIONS_TEST_DATABASE_URL` (CI job „Tests"),
 * in a database of its own.
 */
import { randomUUID } from 'node:crypto';

import { type CreateSchedulePollBody } from '@gruenerator/contracts';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { runMigrations } from '../../database/services/PostgresService/migrations.js';
import { berlinDay, shiftDay } from '../briefing/time.js';

const url = process.env.MIGRATIONS_TEST_DATABASE_URL;
let pool: pg.Pool;
const query = async <T>(text: string, params?: unknown[]): Promise<T[]> =>
  (await pool.query(text, params)).rows as T[];

vi.mock('../../database/services/PostgresService.js', async (original) => ({
  ...(await original<object>()),
  getPostgresInstance: () => ({
    query,
    transaction: async <T>(run: (tx: pg.PoolClient) => Promise<T>) => {
      const tx = await pool.connect();
      try {
        await tx.query('BEGIN');
        const result = await run(tx);
        await tx.query('COMMIT');
        return result;
      } catch (error) {
        await tx.query('ROLLBACK');
        throw error;
      } finally {
        tx.release();
      }
    },
  }),
}));
const notify = vi.hoisted(() => ({
  createNotification: vi.fn(async (_n: unknown) => {}),
  createNotificationsForUsers: vi.fn(async (_ids: string[], _n: unknown) => {}),
  hasUnreadInGroup: vi.fn(async () => false),
  deleteNotificationGroups: vi.fn(async (_keys: string[]) => {}),
}));
vi.mock('../notifications/NotificationService.js', () => notify);
const removeAllGroupShares = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('../groups/groupShareWriter.js', () => ({ removeAllGroupShares }));

const {
  answerPoll,
  asPerson,
  createPoll,
  decidePoll,
  listPolls,
  openPoll,
  removeAnswerOf,
  resolvePollToken,
  trashPoll,
  updatePoll,
  withdrawAnswer,
} = await import('./pollService.js');
const { sweepSchedulePolls } = await import('../cleanup/schedulePollSweeper.js');

const [OWNER, FRIEND, STRANGER, PROJECT] = [0, 1, 2, 3].map(() => randomUUID());
const today = berlinDay(new Date());
const day = (offset: number) => shiftDay(today, offset);
const slot = (offset: number, startTime: string | null = null, endTime: string | null = null) => ({
  day: day(offset),
  startTime,
  endTime,
});
const guest = (guestSecret: string | null = null) => ({ userId: null, guestSecret });
const code = (value: string) => expect.objectContaining({ code: value }) as unknown;

const create = (over: Partial<CreateSchedulePollBody> = {}) =>
  createPoll(OWNER, {
    title: 'Vorstand',
    description: null,
    location: null,
    closesOn: null,
    linkAccess: 'public',
    options: [slot(5, '18:00', '20:00'), slot(3)],
    ...over,
  });

describe.skipIf(!url)('Terminumfragen', () => {
  const dbName = `schedule_polls_${randomUUID().replace(/-/g, '')}`;
  const admin = new pg.Pool({ connectionString: url });

  beforeAll(async () => {
    await admin.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
    for (const [id, name] of [
      [OWNER, 'Mira'],
      [FRIEND, 'Freda'],
      [STRANGER, 'Sam'],
    ]) {
      await query('INSERT INTO profiles (id, display_name, email) VALUES ($1, $2, $3)', [
        id,
        name,
        `${id}@example.org`,
      ]);
    }
    await query('INSERT INTO groups (id, name, created_by, join_token) VALUES ($1, $2, $3, $4)', [
      PROJECT,
      'Fraktion',
      OWNER,
      PROJECT,
    ]);
    await query(
      `INSERT INTO group_memberships (group_id, user_id, role, is_active) VALUES ($1, $2, 'member', TRUE)`,
      [PROJECT, FRIEND]
    );
  }, 120_000);

  afterAll(async () => {
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin.end();
  });

  beforeEach(async () => {
    vi.clearAllMocks();
    await query('DELETE FROM schedule_polls');
  });

  it('stores a poll and gives its dates back in order of time', async () => {
    const { id, shareToken } = await create({
      description: '',
      location: 'Büro',
      closesOn: day(2),
      options: [slot(5, '18:00', '20:00'), slot(3), slot(5, '09:30'), slot(3)],
    });
    const poll = await openPoll(shareToken, asPerson(OWNER));
    expect(poll).toMatchObject({
      title: 'Vorstand',
      description: null,
      location: 'Büro',
      closesOn: day(2),
      ownerName: 'Mira',
      status: 'open',
      viewer: 'owner',
      manage: { id, linkAccess: 'public' },
    });
    expect(poll.options.map((o) => [o.day, o.startTime, o.endTime])).toEqual([
      [day(3), null, null],
      [day(5), '09:30', null],
      [day(5), '18:00', '20:00'],
    ]);
  });

  it('refuses dates in the past, but not today', async () => {
    await expect(create({ options: [slot(-1)] })).rejects.toEqual(code('PAST_DATE'));
    await expect(create({ closesOn: day(-1) })).rejects.toEqual(code('PAST_DATE'));
    await expect(create({ options: [slot(0)] })).resolves.toBeTruthy();
  });

  it('refuses dates that would put off the deletion for years', async () => {
    await expect(create({ options: [slot(731)] })).rejects.toEqual(code('TOO_FAR_AHEAD'));
    await expect(create({ closesOn: '9999-12-31' })).rejects.toEqual(code('TOO_FAR_AHEAD'));
    await expect(create({ options: [slot(730)] })).resolves.toBeTruthy();
  });

  describe('who may open it', () => {
    it('follows the link access, and is gone from the Papierkorb', async () => {
      const open = await create();
      const account = await create({ linkAccess: 'account' });
      for (const { shareToken } of [open, account]) {
        expect((await openPoll(shareToken, asPerson(STRANGER))).viewer).toBe('account');
      }
      expect((await openPoll(open.shareToken, guest())).viewer).toBe('guest');
      await expect(openPoll(account.shareToken, guest())).rejects.toEqual(code('LOGIN_REQUIRED'));
      await expect(
        answerPoll(account.shareToken, guest(), { name: 'Gast', votes: {} })
      ).rejects.toEqual(code('LOGIN_REQUIRED'));

      await trashPoll(OWNER, account.id);
      for (const viewer of [asPerson(OWNER), asPerson(STRANGER), guest()]) {
        await expect(openPoll(account.shareToken, viewer)).rejects.toEqual(code('NOT_FOUND'));
        await expect(openPoll('0'.repeat(32), viewer)).rejects.toEqual(code('NOT_FOUND'));
      }
    });

    it('lets nobody but the owner manage', async () => {
      const { id, shareToken } = await create();
      const answered = await answerPoll(shareToken, asPerson(FRIEND), {
        votes: { [await firstOption(shareToken)]: 'yes' },
      });
      const refused = [
        () => updatePoll(FRIEND, id, { title: 'Meins' }),
        () => decidePoll(FRIEND, id, null),
        () => trashPoll(FRIEND, id),
        () => removeAnswerOf(FRIEND, id, answered.poll.answers![0].id),
      ];
      for (const attempt of refused) await expect(attempt()).rejects.toEqual(code('NOT_FOUND'));
    });
  });

  it('lists own polls and those in my projects', async () => {
    const { id, shareToken } = await create();
    expect(await listPolls(FRIEND)).toEqual([]);
    expect(await resolvePollToken(id, FRIEND)).toBeNull();
    await query(
      `INSERT INTO group_content_shares (group_id, content_type, content_id, shared_by_user_id)
       VALUES ($1, 'schedule_polls', $2, $3)`,
      [PROJECT, id, OWNER]
    );
    expect(await listPolls(FRIEND)).toEqual([
      expect.objectContaining({
        id,
        isOwner: false,
        ownerName: 'Mira',
        status: 'open',
        optionCount: 2,
        createdAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT.*Z$/),
        firstDay: day(3),
        lastDay: day(5),
        chosen: null,
      }),
    ]);
    expect(await resolvePollToken(id, FRIEND)).toBe(shareToken);
    expect(await resolvePollToken(id, STRANGER)).toBeNull();
    expect(await listPolls(STRANGER)).toEqual([]);

    await trashPoll(OWNER, id);
    expect(await listPolls(FRIEND)).toEqual([]);
    expect(await listPolls(OWNER)).toEqual([]);
  });

  async function firstOption(shareToken: string): Promise<string> {
    return (await openPoll(shareToken, asPerson(OWNER))).options[0].id;
  }

  describe('answering', () => {
    it('keeps one answer per person and tells the owner once', async () => {
      const { shareToken } = await create();
      const [a, b] = (await openPoll(shareToken, asPerson(FRIEND))).options;
      await answerPoll(shareToken, asPerson(FRIEND), { votes: { [a.id]: 'yes', [b.id]: 'no' } });
      const { poll, guestSecret } = await answerPoll(shareToken, asPerson(FRIEND), {
        votes: { [b.id]: 'maybe' },
      });
      expect(guestSecret).toBeNull();
      expect(poll.answerCount).toBe(1);
      expect(poll.myAnswer).toEqual({ name: 'Freda', votes: { [b.id]: 'maybe' } });
      await vi.waitFor(() => expect(notify.createNotification).toHaveBeenCalledTimes(1));
      expect(notify.createNotification.mock.calls[0][0]).toMatchObject({
        userId: OWNER,
        type: 'schedule_poll_answer',
        actionUrl: `/termine/${shareToken}`,
      });
    });

    it('tells the owner once until they read it, and never the name of a guest', async () => {
      const { shareToken } = await create();
      const votes = { [await firstOption(shareToken)]: 'yes' as const };
      await answerPoll(shareToken, guest(), { name: 'evil.example', votes });
      await vi.waitFor(() => expect(notify.createNotification).toHaveBeenCalledTimes(1));
      expect(JSON.stringify(notify.createNotification.mock.calls)).not.toContain('evil.example');

      notify.hasUnreadInGroup.mockResolvedValueOnce(true);
      await answerPoll(shareToken, guest(), { name: 'Gast 2', votes });
      await vi.waitFor(() => expect(notify.hasUnreadInGroup).toHaveBeenCalledTimes(2));
      expect(notify.createNotification).toHaveBeenCalledTimes(1);
    });

    it('ties a guest to the secret of this one poll', async () => {
      const first = await create();
      const second = await create();
      const votes = { [await firstOption(first.shareToken)]: 'yes' as const };
      await expect(answerPoll(first.shareToken, guest(), { votes })).rejects.toEqual(
        code('NAME_REQUIRED')
      );
      const { guestSecret } = await answerPoll(first.shareToken, guest(), { name: 'Gast', votes });
      expect(guestSecret).toMatch(/^[a-f0-9]{64}$/);
      const [row] = await query<{ guest_secret_hash: string }>(
        'SELECT guest_secret_hash FROM schedule_poll_answers'
      );
      expect(row.guest_secret_hash).not.toBe(guestSecret);

      expect((await openPoll(first.shareToken, guest(guestSecret))).myAnswer?.name).toBe('Gast');
      expect((await openPoll(second.shareToken, guest(guestSecret))).myAnswer).toBeNull();

      // Where the secret has no answer it is worth nothing: the guest gets a new one.
      const other = await answerPoll(second.shareToken, guest(guestSecret), {
        name: 'Gast',
        votes: { [await firstOption(second.shareToken)]: 'no' },
      });
      expect(other.guestSecret).not.toBe(guestSecret);

      const renamed = await answerPoll(first.shareToken, guest(guestSecret), {
        name: 'Gast 2',
        votes,
      });
      expect(renamed.poll).toMatchObject({ answerCount: 1, myAnswer: { name: 'Gast 2' } });
      expect((await withdrawAnswer(first.shareToken, guest(guestSecret))).answerCount).toBe(0);
    });

    it('withdraws nothing for a guest without a secret', async () => {
      const { shareToken } = await create();
      await answerPoll(shareToken, guest(), {
        name: 'Gast',
        votes: { [await firstOption(shareToken)]: 'yes' },
      });
      expect((await withdrawAnswer(shareToken, guest())).answerCount).toBe(1);
    });

    it('refuses dates of another poll', async () => {
      const [one, two] = [await create(), await create()];
      await expect(
        answerPoll(one.shareToken, asPerson(FRIEND), {
          votes: { [await firstOption(two.shareToken)]: 'yes' },
        })
      ).rejects.toEqual(code('UNKNOWN_OPTION'));
    });

    it('stops after the deadline and once the date is fixed', async () => {
      const { id, shareToken } = await create();
      const option = await firstOption(shareToken);
      const attempt = () =>
        answerPoll(shareToken, asPerson(FRIEND), { votes: { [option]: 'yes' } });

      await query('UPDATE schedule_polls SET closes_on = $2 WHERE id = $1', [id, day(-1)]);
      await expect(attempt()).rejects.toEqual(code('POLL_CLOSED'));
      await expect(withdrawAnswer(shareToken, asPerson(FRIEND))).rejects.toEqual(
        code('POLL_CLOSED')
      );
      // An old deadline that stays must not block other changes.
      await updatePoll(OWNER, id, { title: 'Neu', closesOn: day(-1) });

      await updatePoll(OWNER, id, { closesOn: null });
      await decidePoll(OWNER, id, option);
      await expect(attempt()).rejects.toEqual(code('POLL_CLOSED'));
      await decidePoll(OWNER, id, null);
      await expect(attempt()).resolves.toBeTruthy();
    });

    it('takes 200 answers and not one more', async () => {
      const { id, shareToken } = await create();
      await query(
        `INSERT INTO schedule_poll_answers (poll_id, guest_name, guest_secret_hash)
         SELECT $1, 'Gast', n::text FROM generate_series(1, 199) n`,
        [id]
      );
      const votes = { [await firstOption(shareToken)]: 'yes' as const };
      const results = await Promise.allSettled(
        [FRIEND, STRANGER].map((user) => answerPoll(shareToken, asPerson(user), { votes }))
      );
      expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
      expect((await openPoll(shareToken, guest())).answerCount).toBe(200);
    });
  });

  describe('changing', () => {
    it('changes only what is named and clears with null', async () => {
      const { id, shareToken } = await create({ location: 'Büro', description: 'Bitte alle' });
      await updatePoll(OWNER, id, { location: null });
      expect(await openPoll(shareToken, asPerson(OWNER))).toMatchObject({
        title: 'Vorstand',
        location: null,
        description: 'Bitte alle',
        manage: { linkAccess: 'public' },
      });
    });

    it('drops a date with votes only when told to', async () => {
      const { id, shareToken } = await create();
      const [voted, free] = (await openPoll(shareToken, asPerson(OWNER))).options;
      await answerPoll(shareToken, asPerson(FRIEND), { votes: { [voted.id]: 'yes' } });

      await expect(updatePoll(OWNER, id, { removeOptionIds: [voted.id] })).rejects.toEqual(
        code('OPTION_HAS_VOTES')
      );
      await updatePoll(OWNER, id, { removeOptionIds: [voted.id], discardVotes: true });
      const poll = await openPoll(shareToken, asPerson(OWNER));
      expect(poll.options.map((o) => o.id)).toEqual([free.id]);
      expect(poll.answers?.[0].votes).toEqual({});

      await expect(updatePoll(OWNER, id, { removeOptionIds: [free.id] })).rejects.toEqual(
        code('NO_OPTIONS_LEFT')
      );
      await expect(updatePoll(OWNER, id, { removeOptionIds: [voted.id] })).rejects.toEqual(
        code('UNKNOWN_OPTION')
      );
    });

    it('holds the limit of 50 dates and undoes the whole change', async () => {
      const { id, shareToken } = await create();
      await expect(
        updatePoll(OWNER, id, {
          title: 'Zu viele',
          addOptions: Array.from({ length: 49 }, (_, i) => slot(10 + i)),
        })
      ).rejects.toEqual(code('TOO_MANY_OPTIONS'));
      const poll = await openPoll(shareToken, asPerson(OWNER));
      expect([poll.title, poll.options.length]).toEqual(['Vorstand', 2]);
    });

    it('never loses a vote silently when a date goes at the same moment', async () => {
      for (let round = 0; round < 10; round++) {
        const { id, shareToken } = await create();
        const option = await firstOption(shareToken);
        const [answered, removed] = await Promise.allSettled([
          answerPoll(shareToken, asPerson(FRIEND), { votes: { [option]: 'yes' } }),
          updatePoll(OWNER, id, { removeOptionIds: [option] }),
        ]);
        // Whoever got the row first wins, the other one hears about it.
        const lost = answered.status === 'rejected' ? answered : removed;
        expect([answered.status, removed.status].sort()).toEqual(['fulfilled', 'rejected']);
        expect((lost as PromiseRejectedResult).reason).toEqual(
          code(answered.status === 'rejected' ? 'UNKNOWN_OPTION' : 'OPTION_HAS_VOTES')
        );
      }
    });
  });

  it('takes no answer once the date is fixed at the same moment', async () => {
    for (let round = 0; round < 10; round++) {
      const { id, shareToken } = await create();
      const [option] = (await openPoll(shareToken, asPerson(OWNER))).options;
      notify.createNotificationsForUsers.mockClear();
      const [answered] = await Promise.allSettled([
        answerPoll(shareToken, asPerson(FRIEND), { votes: { [option.id]: 'yes' } }),
        decidePoll(OWNER, id, option.id),
      ]);
      const told = notify.createNotificationsForUsers.mock.calls[0]?.[0] ?? [];
      expect(told).toEqual(answered.status === 'fulfilled' ? [FRIEND] : []);
    }
  });

  it('waits for the decision before it looks whether there is one', async () => {
    const { id, shareToken } = await create();
    const [option] = (await openPoll(shareToken, asPerson(OWNER))).options;
    const tx = await pool.connect();
    await tx.query('BEGIN');
    await tx.query('SELECT 1 FROM schedule_polls WHERE id = $1 FOR UPDATE', [id]);
    const answered = answerPoll(shareToken, asPerson(FRIEND), { votes: { [option.id]: 'yes' } });
    const refused = expect(answered).rejects.toEqual(code('POLL_CLOSED'));
    await new Promise((resolve) => setTimeout(resolve, 200));
    await tx.query('UPDATE schedule_poll_options SET chosen_at = now() WHERE id = $1', [option.id]);
    await tx.query('COMMIT');
    tx.release();
    await refused;
  });

  it('does not remove the fixed date', async () => {
    const { id, shareToken } = await create();
    const [option] = (await openPoll(shareToken, asPerson(OWNER))).options;
    await decidePoll(OWNER, id, option.id);
    await expect(
      updatePoll(OWNER, id, { removeOptionIds: [option.id], discardVotes: true })
    ).rejects.toEqual(code('OPTION_IS_CHOSEN'));
  });

  it('fixes one date, tells the others with an account, and can fix another', async () => {
    const { id, shareToken } = await create();
    const [a, b] = (await openPoll(shareToken, asPerson(OWNER))).options;
    for (const user of [OWNER, FRIEND]) {
      await answerPoll(shareToken, asPerson(user), { votes: { [a.id]: 'yes' } });
    }
    await answerPoll(shareToken, guest(), { name: 'Gast', votes: { [a.id]: 'yes' } });

    await decidePoll(OWNER, id, a.id);
    expect(notify.createNotificationsForUsers).toHaveBeenCalledTimes(1);
    expect(notify.createNotificationsForUsers.mock.calls[0][0]).toEqual([FRIEND]);
    notify.createNotificationsForUsers.mockClear();
    await decidePoll(OWNER, id, a.id);
    expect(notify.createNotificationsForUsers).not.toHaveBeenCalled();
    await decidePoll(OWNER, id, b.id);
    const poll = await openPoll(shareToken, guest());
    expect(poll.status).toBe('decided');
    expect(poll.options.filter((o) => o.isChosen).map((o) => o.id)).toEqual([b.id]);
    expect((await listPolls(OWNER))[0].chosen).toMatchObject({ day: day(5), startTime: '18:00' });
    await expect(decidePoll(OWNER, id, randomUUID())).rejects.toEqual(code('UNKNOWN_OPTION'));
  });

  it('removes a single answer', async () => {
    const { id, shareToken } = await create();
    const { poll } = await answerPoll(shareToken, asPerson(FRIEND), {
      votes: { [await firstOption(shareToken)]: 'yes' },
    });
    await removeAnswerOf(OWNER, id, poll.answers![0].id);
    expect((await openPoll(shareToken, guest())).answerCount).toBe(0);
    await expect(removeAnswerOf(OWNER, id, poll.answers![0].id)).rejects.toEqual(code('NOT_FOUND'));
  });

  it('sweeps 90 days after the last date, out of the Papierkorb too', async () => {
    const live = await create();
    const old = await create();
    const trashed = await create();
    const borderline = await create();
    const age = (id: string, days: number) =>
      query('UPDATE schedule_poll_options SET day = $2 WHERE poll_id = $1 AND start_time IS NULL', [
        id,
        day(-days),
      ]).then(() =>
        query('DELETE FROM schedule_poll_options WHERE poll_id = $1 AND start_time IS NOT NULL', [
          id,
        ])
      );
    await age(old.id, 91);
    await age(trashed.id, 91);
    await age(borderline.id, 90);
    await trashPoll(OWNER, trashed.id);

    expect(await sweepSchedulePolls()).toBe(2);
    const left = await query<{ id: string }>('SELECT id FROM schedule_polls');
    expect(left.map((r) => r.id).sort()).toEqual([live.id, borderline.id].sort());
    expect(removeAllGroupShares).toHaveBeenCalledWith({
      contentType: 'schedule_polls',
      contentId: old.id,
    });
    expect(notify.deleteNotificationGroups).toHaveBeenCalledWith([
      `schedule-poll-${old.id}-answers`,
      `schedule-poll-${old.id}-decided`,
    ]);
  });
});
