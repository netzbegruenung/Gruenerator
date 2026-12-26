import { type MeetingListItem } from '@gruenerator/contracts';
import { slugifyName } from '@gruenerator/shared/utils';

/** What is new in all three, then each on its own. */
export const RECENT_PATH = '/meetings';
export const RECORDINGS_PATH = '/meetings/aufnahmen';
/** The Reisekosten are not limited to admins, so their own pages stay under `/reisekosten`. */
export const EXPENSES_PATH = '/meetings/reisekosten';
/** Opens the list with the dialog that asks for the consent. */
export const RECORD_PATH = '/meetings?aufnehmen=1';
/** The running recording. */
export const RECORDING_PATH = '/meetings/aufnahme';
/** By the id of the recording: the upload comes before there is a meeting. */
export const evaluationPath = (recordingId: string): string =>
  `/meetings/auswertung/${recordingId}`;

/** `/meetings/<title>-<suffix>`: only the suffix is looked up, the title may change. */
export const meetingPath = ({ title, slugSuffix }: Pick<MeetingListItem, 'title' | 'slugSuffix'>) =>
  `/meetings/${slugifyName(title, 'meeting')}-${slugSuffix}`;

export const reviewPath = (meeting: Pick<MeetingListItem, 'title' | 'slugSuffix'>): string =>
  `${meetingPath(meeting)}/pruefen`;
