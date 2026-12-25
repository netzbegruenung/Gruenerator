import { describe, expect, it } from 'vitest';

import { type PollData, pollStatus, rankOptions, toPollView } from './pollResults.js';

const option = (id: string, day = '2027-01-10') => ({
  id,
  day,
  startTime: null,
  endTime: null,
  isChosen: false,
});
const answer = (
  id: string,
  votes: PollData['answers'][number]['votes'],
  who: { userId?: string; guestSecretHash?: string } = {}
) => ({
  id,
  name: `Name ${id}`,
  userId: who.userId ?? null,
  guestSecretHash: who.guestSecretHash ?? null,
  votes,
});
const poll = (over: Partial<PollData> = {}): PollData => ({
  id: 'p1',
  userId: 'owner',
  title: 'Vorstand',
  description: null,
  location: null,
  linkAccess: 'public',
  closesOn: null,
  ownerName: 'Mira',
  options: [option('a'), option('b', '2027-01-12')],
  answers: [
    answer('1', { a: 'yes', b: 'no' }, { userId: 'anna' }),
    answer('2', { a: 'maybe' }, { guestSecretHash: 'hash' }),
  ],
  ...over,
});

const best = (answers: PollData['answers'], ids = ['a', 'b']) =>
  rankOptions({ options: ids.map((id) => option(id)), answers })
    .filter((o) => o.isBest)
    .map((o) => o.id);

describe('pollStatus', () => {
  it('stays open through the last day and closes the day after', () => {
    const closing = { isDecided: false, closesOn: '2027-01-05' };
    expect(pollStatus(closing, '2027-01-05')).toBe('open');
    expect(pollStatus(closing, '2027-01-06')).toBe('closed');
    expect(pollStatus({ isDecided: false, closesOn: null }, '2030-01-01')).toBe('open');
  });

  it('is decided whatever the deadline says', () => {
    expect(pollStatus({ isDecided: true, closesOn: '2027-01-05' }, '2027-02-01')).toBe('decided');
  });
});

describe('rankOptions', () => {
  it('prefers the date most people can make over the one with more plain yes', () => {
    expect(
      best([
        answer('1', { a: 'maybe', b: 'yes' }),
        answer('2', { a: 'maybe', b: 'yes' }),
        answer('3', { a: 'maybe', b: 'no' }),
      ])
    ).toEqual(['a']);
  });

  it('breaks a tie by the plain yes and keeps a real tie', () => {
    expect(best([answer('1', { a: 'maybe', b: 'yes' })])).toEqual(['b']);
    expect(best([answer('1', { a: 'yes', b: 'yes' })])).toEqual(['a', 'b']);
  });

  it('calls nothing best while nobody can come', () => {
    expect(best([])).toEqual([]);
    expect(best([answer('1', { a: 'no' })])).toEqual([]);
  });
});

describe('toPollView', () => {
  const view = (role: 'owner' | 'account' | 'guest', userId: string | null, hash: string | null) =>
    toPollView(poll(), { role, userId, guestSecretHash: hash }, '2027-01-01');

  it('gives guests the numbers and their own answer, but nobody’s name', () => {
    const guest = view('guest', null, 'hash');
    expect(guest.answers).toBeNull();
    expect(guest.answerCount).toBe(2);
    expect(guest.options[0]).toMatchObject({ yes: 1, maybe: 1, no: 0, isBest: true });
    expect(guest.myAnswer).toEqual({ name: 'Name 2', votes: { a: 'maybe' } });
    expect(guest.manage).toBeNull();
    expect(JSON.stringify(guest)).not.toContain('Name 1');
  });

  it('never hands out a secret hash', () => {
    for (const role of ['owner', 'account', 'guest'] as const) {
      expect(JSON.stringify(view(role, role === 'guest' ? null : 'anna', null))).not.toContain(
        'hash'
      );
    }
  });

  it('does not take an answer without a match for the viewer’s own', () => {
    // Both sides are null here: a guest without a cookie and an answer with an account.
    expect(view('guest', null, null).myAnswer).toBeNull();
  });

  it('names people with an account to each other and lets only the owner manage', () => {
    const anna = view('account', 'anna', null);
    expect(anna.answers?.map((a) => [a.name, a.isGuest, a.isMine])).toEqual([
      ['Name 1', false, true],
      ['Name 2', true, false],
    ]);
    expect(anna.manage).toBeNull();
    expect(view('owner', 'owner', null).manage).toEqual({ id: 'p1', linkAccess: 'public' });
  });

  it('promises deletion 90 days after the last proposed day', () => {
    expect(view('guest', null, null).deletedAfter).toBe('2027-04-12');
  });
});
