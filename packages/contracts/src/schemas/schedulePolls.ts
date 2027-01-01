/**
 * Terminumfragen („Wann können alle?"): apps/api/services/schedulePolls/.
 * Days and times are wall-clock time in Germany and Austria; there are no time zones.
 */
import { z } from 'zod';

export const SCHEDULE_POLL_TITLE_MAX = 200;
export const SCHEDULE_POLL_TEXT_MAX = 2000;
export const SCHEDULE_POLL_LOCATION_MAX = 300;
export const SCHEDULE_POLL_NAME_MAX = 80;
export const SCHEDULE_POLL_OPTIONS_MAX = 50;
export const SCHEDULE_POLL_ANSWERS_MAX = 200;
/** A poll is deleted for good this many days after its last proposed day. */
export const SCHEDULE_POLL_KEEP_DAYS = 90;
export const SCHEDULE_POLL_MAX_DAYS_AHEAD = 2 * 365;

/** Round trip, because `Date.parse` accepts 2026-02-30 and turns it into March. */
export const isoDaySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((day) => {
    const time = Date.parse(`${day}T00:00:00Z`);
    return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === day;
  }, 'kein gültiges Datum');

export const clockTimeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Uhrzeit bitte als HH:MM');

/** Without `startTime` the date is for the whole day. */
export const schedulePollSlotSchema = z
  .object({
    day: isoDaySchema,
    startTime: clockTimeSchema.nullable(),
    endTime: clockTimeSchema.nullable(),
  })
  .refine(
    (slot) => slot.endTime === null || (slot.startTime !== null && slot.endTime > slot.startTime),
    'Das Ende muss nach dem Beginn liegen'
  );
export type SchedulePollSlot = z.infer<typeof schedulePollSlotSchema>;

export const schedulePollVoteSchema = z.enum(['yes', 'maybe', 'no']);
export type SchedulePollVote = z.infer<typeof schedulePollVoteSchema>;

/** `account`: everybody with the link and an account. `public`: guests too. */
export const schedulePollLinkAccessSchema = z.enum(['account', 'public']);
export type SchedulePollLinkAccess = z.infer<typeof schedulePollLinkAccessSchema>;

export const schedulePollStatusSchema = z.enum(['open', 'closed', 'decided']);
export type SchedulePollStatus = z.infer<typeof schedulePollStatusSchema>;

export const schedulePollOptionSchema = z.object({
  id: z.string(),
  day: z.string(),
  startTime: z.string().nullable(),
  endTime: z.string().nullable(),
  yes: z.number().int(),
  maybe: z.number().int(),
  no: z.number().int(),
  isChosen: z.boolean(),
});
export type SchedulePollOption = z.infer<typeof schedulePollOptionSchema>;

/** An option without an entry has not been answered yet. */
export const schedulePollVotesSchema = z.record(z.string(), schedulePollVoteSchema);
export type SchedulePollVotes = z.infer<typeof schedulePollVotesSchema>;

export const schedulePollAnswerSchema = z.object({
  id: z.string(),
  name: z.string(),
  isGuest: z.boolean(),
  isMine: z.boolean(),
  votes: schedulePollVotesSchema,
});
export type SchedulePollAnswer = z.infer<typeof schedulePollAnswerSchema>;

export const schedulePollSchema = z.object({
  title: z.string(),
  description: z.string().nullable(),
  location: z.string().nullable(),
  status: schedulePollStatusSchema,
  /** Last day to answer. */
  closesOn: z.string().nullable(),
  /** The day after which the poll is gone. */
  deletedAfter: z.string(),
  ownerName: z.string(),
  options: z.array(schedulePollOptionSchema),
  answerCount: z.number().int(),
  /** Null for guests: names are only for people with an account. */
  answers: z.array(schedulePollAnswerSchema).nullable(),
  myAnswer: z.object({ name: z.string(), votes: schedulePollVotesSchema }).nullable(),
  viewer: z.enum(['owner', 'account', 'guest']),
  /** Only for the owner. */
  manage: z.object({ id: z.string(), linkAccess: schedulePollLinkAccessSchema }).nullable(),
});
export type SchedulePoll = z.infer<typeof schedulePollSchema>;

export const schedulePollListItemSchema = z.object({
  id: z.string(),
  shareToken: z.string(),
  title: z.string(),
  status: schedulePollStatusSchema,
  closesOn: z.string().nullable(),
  isOwner: z.boolean(),
  ownerName: z.string(),
  answerCount: z.number().int(),
  optionCount: z.number().int(),
  createdAt: z.string(),
  firstDay: z.string(),
  lastDay: z.string(),
  chosen: z
    .object({ day: z.string(), startTime: z.string().nullable(), endTime: z.string().nullable() })
    .nullable(),
});
export type SchedulePollListItem = z.infer<typeof schedulePollListItemSchema>;

/** Without control characters (Postgres refuses NUL) and direction marks that disguise a name. */
const cleanText = () =>
  z
    .string()
    .overwrite((text) => text.replace(/[^\P{Cc}\n\r\t]|[\u202a-\u202e\u2066-\u2069]/gu, ''));

const textFields = {
  description: cleanText().trim().max(SCHEDULE_POLL_TEXT_MAX).nullable(),
  location: cleanText().trim().max(SCHEDULE_POLL_LOCATION_MAX).nullable(),
  closesOn: isoDaySchema.nullable(),
  linkAccess: schedulePollLinkAccessSchema,
};
const titleField = cleanText().trim().min(1).max(SCHEDULE_POLL_TITLE_MAX);

export const createSchedulePollBodySchema = z.object({
  title: titleField,
  description: textFields.description.default(null),
  location: textFields.location.default(null),
  closesOn: textFields.closesOn.default(null),
  linkAccess: textFields.linkAccess.default('account'),
  options: z.array(schedulePollSlotSchema).min(1).max(SCHEDULE_POLL_OPTIONS_MAX),
});
export type CreateSchedulePollBody = z.infer<typeof createSchedulePollBodySchema>;

export const updateSchedulePollBodySchema = z.object({
  title: titleField.optional(),
  description: textFields.description.optional(),
  location: textFields.location.optional(),
  closesOn: textFields.closesOn.optional(),
  linkAccess: textFields.linkAccess.optional(),
  addOptions: z.array(schedulePollSlotSchema).max(SCHEDULE_POLL_OPTIONS_MAX).optional(),
  removeOptionIds: z.array(z.guid()).max(SCHEDULE_POLL_OPTIONS_MAX).optional(),
  /** Without it, removing an option somebody answered is refused. */
  discardVotes: z.boolean().optional(),
});
export type UpdateSchedulePollBody = z.infer<typeof updateSchedulePollBodySchema>;

export const answerSchedulePollBodySchema = z.object({
  /** Needed from guests, ignored for people with an account. */
  name: cleanText().trim().min(1).max(SCHEDULE_POLL_NAME_MAX).optional(),
  votes: z.record(z.guid(), schedulePollVoteSchema).refine((votes) => {
    const count = Object.keys(votes).length;
    return count > 0 && count <= SCHEDULE_POLL_OPTIONS_MAX;
  }, 'Bitte mindestens einen Termin beantworten'),
});
export type AnswerSchedulePollBody = z.infer<typeof answerSchedulePollBodySchema>;

export const schedulePollFitSchema = z.enum(['free', 'tight', 'busy']);
export type SchedulePollFit = z.infer<typeof schedulePollFitSchema>;

/** How the dates of a poll fit the calendars of the person who asks. Never stored. */
export const schedulePollMatchSchema = z.object({
  /** Empty when no calendar could be read: a date without one is not free. */
  options: z.array(
    z.object({ optionId: z.string(), fit: schedulePollFitSchema, events: z.array(z.string()) })
  ),
  read: z.array(z.string()),
  unreadable: z.array(z.string()),
});
export type SchedulePollMatch = z.infer<typeof schedulePollMatchSchema>;

export const schedulePollErrorCodeSchema = z.enum([
  'NOT_FOUND',
  'LOGIN_REQUIRED',
  'POLL_CLOSED',
  'OPTION_HAS_VOTES',
  'OPTION_IS_CHOSEN',
  'UNKNOWN_OPTION',
  'NO_OPTIONS_LEFT',
  'TOO_MANY_OPTIONS',
  'TOO_MANY_ANSWERS',
  'PAST_DATE',
  'TOO_FAR_AHEAD',
  'NAME_REQUIRED',
]);
export type SchedulePollErrorCode = z.infer<typeof schedulePollErrorCodeSchema>;

export const schedulePollErrorSchema = z.object({
  error: z.string(),
  code: schedulePollErrorCodeSchema,
});
export type SchedulePollError = z.infer<typeof schedulePollErrorSchema>;
