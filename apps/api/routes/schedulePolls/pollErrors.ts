import { type SchedulePollError } from '@gruenerator/contracts';

import { PollError } from '../../services/schedulePolls/pollError.js';

type Refused<S extends number> = { status: S; body: SchedulePollError };

const answer = <S extends number>(status: S, error: PollError): Refused<S> => ({
  status,
  body: { error: error.userText, code: error.code },
});

/** What the service refused, as the answer of a managing route. */
export function toManageRefusal(error: unknown): Refused<404> | Refused<409> {
  if (!(error instanceof PollError)) throw error;
  return error.code === 'NOT_FOUND' ? answer(404, error) : answer(409, error);
}

export function toNotFound(error: unknown): Refused<404> {
  if (error instanceof PollError && error.code === 'NOT_FOUND') return answer(404, error);
  throw error;
}

/** The same for the poll page; 401 makes it offer the login. */
export function toOpenRefusal(error: unknown): Refused<401> | Refused<404> {
  if (error instanceof PollError && error.code === 'LOGIN_REQUIRED') return answer(401, error);
  return toNotFound(error);
}

export function toAnswerRefusal(error: unknown): Refused<401> | Refused<404> | Refused<409> {
  if (!(error instanceof PollError)) throw error;
  if (error.code === 'LOGIN_REQUIRED' || error.code === 'NOT_FOUND') return toOpenRefusal(error);
  return answer(409, error);
}
