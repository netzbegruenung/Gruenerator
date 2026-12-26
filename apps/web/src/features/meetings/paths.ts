import { type MeetingListItem } from '@gruenerator/contracts';
import { meetingPath } from '@gruenerator/shared/utils';

export { evaluationPath, meetingPath } from '@gruenerator/shared/utils';

/** What is new in all three, then each on its own. */
export const RECENT_PATH = '/meetings';
export const CALENDAR_PATH = '/meetings/kalender';
export const MY_CALENDAR_PATH = `${CALENDAR_PATH}/mein`;
export const RECORDINGS_PATH = '/meetings/aufnahmen';
/** The Reisekosten are not limited to admins, so their own pages stay under `/reisekosten`. */
export const EXPENSES_PATH = '/meetings/reisekosten';
/** Opens the list with the dialog that asks for the consent. */
export const RECORD_PATH = '/meetings?aufnehmen=1';
/** The running recording. */
export const RECORDING_PATH = '/meetings/aufnahme';
export const reviewPath = (meeting: Pick<MeetingListItem, 'title' | 'slugSuffix'>): string =>
  `${meetingPath(meeting)}/pruefen`;
