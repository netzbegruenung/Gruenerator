/**
 * Terminumfragen: every rule about creating, changing, answering and deciding.
 * The HTTP routes, the chat tools and the MCP tools only call this file. A rule
 * that says no throws `PollError`.
 */
import { createHash, randomBytes } from 'node:crypto';

import { SCHEDULE_POLL_COPY } from '@gruenerator/contracts';
import {
  type AnswerSchedulePollBody,
  type CreateSchedulePollBody,
  SCHEDULE_POLL_ANSWERS_MAX,
  SCHEDULE_POLL_MAX_DAYS_AHEAD,
  SCHEDULE_POLL_OPTIONS_MAX,
  type SchedulePoll,
  type SchedulePollListItem,
  type UpdateSchedulePollBody,
} from '@gruenerator/contracts';

import { createLogger } from '../../utils/logger.js';
import { berlinDay, shiftDay } from '../briefing/time.js';
import {
  createNotification,
  createNotificationsForUsers,
  hasUnreadInGroup,
} from '../notifications/NotificationService.js';
import { trashOwnedRow } from '../trash/ownedRowTrash.js';

import { pollAccess } from './pollAccess.js';
import { PollError } from './pollError.js';
import {
  addOptions,
  type Answerer,
  countAnswers,
  deleteAnswer,
  findAnswerId,
  inPollTransaction,
  insertAnswer,
  insertPoll,
  listPollsFor,
  loadPoll,
  type LockedPoll,
  lockPoll,
  optionIds,
  participantIds,
  pollNotificationKeys,
  removeOptions,
  renameGuest,
  replaceVotes,
  SCHEDULE_POLL_TRASH,
  setChosen,
  tokenForPerson,
  updatePollFields,
} from './pollRepository.js';
import { pollStatus, toPollView } from './pollResults.js';

import type { PoolClient } from 'pg';

const log = createLogger('schedulePolls');

/** Who opens the link: an account, or a guest with the secret from their cookie. */
export interface PollViewer {
  userId: string | null;
  guestSecret: string | null;
}

export const asPerson = (userId: string): PollViewer => ({ userId, guestSecret: null });
export const pollPath = (token: string): string => `/termine/${token}`;

const hashSecret = (secret: string) => createHash('sha256').update(secret).digest('hex');
const today = () => berlinDay(new Date());
const emptyToNull = (text: string | null) => text || null;

/** The deletion date hangs on the last day, so a typo like 9999 would keep the answers forever. */
function refuseBadDays(days: readonly (string | null | undefined)[]): void {
  const last = shiftDay(today(), SCHEDULE_POLL_MAX_DAYS_AHEAD);
  for (const day of days) {
    if (day && day < today()) throw new PollError('PAST_DATE');
    if (day && day > last) throw new PollError('TOO_FAR_AHEAD');
  }
}

async function lockOwn(tx: PoolClient, id: string, userId: string): Promise<LockedPoll> {
  const poll = await lockPoll(tx, { id });
  if (!poll || pollAccess(poll, userId) !== 'owner') throw new PollError('NOT_FOUND');
  return poll;
}

// ── Managing ────────────────────────────────────────────────────────────────

/** Own polls and those shared into this person's projects. */
export function listPolls(userId: string): Promise<SchedulePollListItem[]> {
  return listPollsFor(userId, today());
}

export async function createPoll(
  userId: string,
  body: CreateSchedulePollBody
): Promise<{ id: string; shareToken: string }> {
  refuseBadDays([body.closesOn, ...body.options.map((o) => o.day)]);
  const shareToken = randomBytes(16).toString('hex');
  const id = await inPollTransaction(async (tx) => {
    const pollId = await insertPoll(tx, {
      user_id: userId,
      share_token: shareToken,
      title: body.title,
      description: emptyToNull(body.description),
      location: emptyToNull(body.location),
      link_access: body.linkAccess,
      closes_on: body.closesOn,
    });
    await addOptions(tx, pollId, body.options);
    return pollId;
  });
  return { id, shareToken };
}

export async function updatePoll(
  userId: string,
  id: string,
  body: UpdateSchedulePollBody
): Promise<void> {
  const added = body.addOptions ?? [];
  const removed = body.removeOptionIds ?? [];
  await inPollTransaction(async (tx) => {
    const poll = await lockOwn(tx, id, userId);
    // An old deadline that stays as it is must not block every other change.
    refuseBadDays([
      body.closesOn === poll.closes_on ? null : body.closesOn,
      ...added.map((o) => o.day),
    ]);
    if (removed.length > 0) {
      const existing = await optionIds(tx, id);
      if (removed.some((optionId) => !existing.has(optionId))) {
        throw new PollError('UNKNOWN_OPTION');
      }
      if (removed.some((optionId) => existing.get(optionId)?.isChosen)) {
        throw new PollError('OPTION_IS_CHOSEN');
      }
      if (!body.discardVotes && removed.some((optionId) => existing.get(optionId)?.hasVotes)) {
        throw new PollError('OPTION_HAS_VOTES');
      }
      await removeOptions(tx, id, removed);
    }
    if (added.length > 0) await addOptions(tx, id, added);
    const left = (await optionIds(tx, id)).size;
    if (left === 0) throw new PollError('NO_OPTIONS_LEFT');
    if (left > SCHEDULE_POLL_OPTIONS_MAX) throw new PollError('TOO_MANY_OPTIONS');
    await updatePollFields(tx, id, {
      ...(body.title !== undefined && { title: body.title }),
      ...(body.linkAccess !== undefined && { link_access: body.linkAccess }),
      ...(body.description !== undefined && { description: emptyToNull(body.description) }),
      ...(body.location !== undefined && { location: emptyToNull(body.location) }),
      ...(body.closesOn !== undefined && { closes_on: body.closesOn }),
    });
  });
}

/** Fixes one date and tells everybody with an account who answered; `null` reopens. */
export async function decidePoll(
  userId: string,
  id: string,
  optionId: string | null
): Promise<void> {
  const { poll, people } = await inPollTransaction(async (tx) => {
    const locked = await lockOwn(tx, id, userId);
    const option = optionId ? (await optionIds(tx, id)).get(optionId) : null;
    if (optionId && !option) throw new PollError('UNKNOWN_OPTION');
    // Fixing the same date again is no news.
    if (option?.isChosen) return { poll: locked, people: [] };
    await setChosen(tx, id, optionId);
    return { poll: locked, people: await participantIds(tx, id) };
  });
  const others = people.filter((person) => person !== userId);
  if (!optionId || others.length === 0) return;
  createNotificationsForUsers(others, {
    type: 'schedule_poll_decided',
    title: `Termin steht: ${poll.title}`,
    body: 'Der Termin wurde festgelegt.',
    actionUrl: pollPath(poll.share_token),
    groupKey: pollNotificationKeys(id).decided,
    metadata: { pollId: id },
  }).catch((error: unknown) => log.error('notifying participants failed', { pollId: id, error }));
}

export async function trashPoll(userId: string, id: string): Promise<void> {
  if ((await trashOwnedRow(SCHEDULE_POLL_TRASH, userId, id)) !== 'ok') {
    throw new PollError('NOT_FOUND');
  }
}

/** The owner removes somebody's answer, for example a guest who lost their cookie. */
export async function removeAnswerOf(userId: string, id: string, answerId: string): Promise<void> {
  await inPollTransaction(async (tx) => {
    await lockOwn(tx, id, userId);
    if (!(await deleteAnswer(tx, id, answerId))) throw new PollError('NOT_FOUND');
  });
}

// ── Opening and answering ───────────────────────────────────────────────────

function allowedRole(
  poll: Parameters<typeof pollAccess>[0],
  viewer: PollViewer
): SchedulePoll['viewer'] {
  const access = pollAccess(poll, viewer.userId);
  if (access === 'not_found') throw new PollError('NOT_FOUND');
  if (access === 'login_required') throw new PollError('LOGIN_REQUIRED');
  return access;
}

export async function openPoll(token: string, viewer: PollViewer): Promise<SchedulePoll> {
  const poll = await loadPoll(token);
  const role = allowedRole(poll && { user_id: poll.userId, link_access: poll.linkAccess }, viewer);
  if (!poll) throw new PollError('NOT_FOUND');
  const guestSecretHash = viewer.guestSecret ? hashSecret(viewer.guestSecret) : null;
  return toPollView(poll, { role, userId: viewer.userId, guestSecretHash }, today());
}

/** Locks a poll the viewer may answer right now. */
async function lockOpenPoll(
  tx: PoolClient,
  token: string,
  viewer: PollViewer
): Promise<LockedPoll> {
  const poll = await lockPoll(tx, { token });
  allowedRole(poll, viewer);
  if (!poll) throw new PollError('NOT_FOUND');
  const status = pollStatus({ isDecided: poll.is_decided, closesOn: poll.closes_on }, today());
  if (status !== 'open') throw new PollError('POLL_CLOSED');
  return poll;
}

const answererOf = (viewer: PollViewer): Answerer | null => {
  if (viewer.userId) return { userId: viewer.userId };
  return viewer.guestSecret ? { guestSecretHash: hashSecret(viewer.guestSecret) } : null;
};

/**
 * One unread note per poll, however many answer: guests need no account, so each
 * answer must not become an e-mail. Without the name, which would outlive the answer.
 */
async function tellOwner(poll: LockedPoll): Promise<void> {
  const groupKey = pollNotificationKeys(poll.id).answers;
  if (await hasUnreadInGroup(groupKey, poll.user_id)) return;
  await createNotification({
    userId: poll.user_id,
    type: 'schedule_poll_answer',
    title: `Neue Antwort: ${poll.title}`,
    body: `Auf deine Umfrage (${SCHEDULE_POLL_COPY.name}) wurde geantwortet.`,
    actionUrl: pollPath(poll.share_token),
    groupKey,
    metadata: { pollId: poll.id },
  });
}

/**
 * Sets the viewer's whole answer. A guest without an answer in this poll gets a
 * fresh secret back, which the route keeps in a cookie.
 */
export async function answerPoll(
  token: string,
  viewer: PollViewer,
  body: AnswerSchedulePollBody
): Promise<{ poll: SchedulePoll; guestSecret: string | null }> {
  const guestName = viewer.userId ? null : (body.name ?? null);
  const { poll, isNew, secret } = await inPollTransaction(async (tx) => {
    const locked = await lockOpenPoll(tx, token, viewer);
    const existing = await optionIds(tx, locked.id);
    if (Object.keys(body.votes).some((optionId) => !existing.has(optionId))) {
      throw new PollError('UNKNOWN_OPTION');
    }
    const known = answererOf(viewer);
    const found = known ? await findAnswerId(tx, locked.id, known) : null;
    if (found) {
      if (guestName) await renameGuest(tx, found, guestName);
      await replaceVotes(tx, found, body.votes);
      return { poll: locked, isNew: false, secret: viewer.guestSecret };
    }
    if (!viewer.userId && !guestName) throw new PollError('NAME_REQUIRED');
    if ((await countAnswers(tx, locked.id)) >= SCHEDULE_POLL_ANSWERS_MAX) {
      throw new PollError('TOO_MANY_ANSWERS');
    }
    const fresh = viewer.userId ? null : randomBytes(32).toString('hex');
    const answerer = viewer.userId
      ? { userId: viewer.userId }
      : { guestSecretHash: hashSecret(fresh ?? '') };
    const answerId = await insertAnswer(tx, locked.id, answerer, guestName);
    await replaceVotes(tx, answerId, body.votes);
    return { poll: locked, isNew: true, secret: fresh };
  });

  const view = await openPoll(token, { userId: viewer.userId, guestSecret: secret });
  if (isNew && poll.user_id !== viewer.userId) {
    tellOwner(poll).catch((error: unknown) =>
      log.error('notifying the owner failed', { pollId: poll.id, error })
    );
  }
  return { poll: view, guestSecret: secret };
}

export async function withdrawAnswer(token: string, viewer: PollViewer): Promise<SchedulePoll> {
  await inPollTransaction(async (tx) => {
    const poll = await lockOpenPoll(tx, token, viewer);
    const answerer = answererOf(viewer);
    const found = answerer ? await findAnswerId(tx, poll.id, answerer) : null;
    if (found) await deleteAnswer(tx, poll.id, found);
  });
  return openPoll(token, viewer);
}

/**
 * The link token for what a person names in the chat: the link itself, its
 * token, or the id of an own poll or one in their projects.
 */
export async function resolvePollToken(ref: string, userId: string): Promise<string | null> {
  const token = /(?:^|\/termine\/)([a-f0-9]{32})(?:$|[/?#])/.exec(ref.trim())?.[1];
  return token ?? tokenForPerson(ref.trim(), userId);
}
