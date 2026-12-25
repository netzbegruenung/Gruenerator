import { type SchedulePollErrorCode } from '@gruenerator/contracts';

const MESSAGES: Record<SchedulePollErrorCode, string> = {
  NOT_FOUND: 'Diese Terminumfrage gibt es nicht (mehr).',
  LOGIN_REQUIRED: 'Bitte melde dich an, um diese Terminumfrage zu öffnen.',
  POLL_CLOSED: 'Diese Terminumfrage nimmt keine Antworten mehr an.',
  OPTION_HAS_VOTES: 'Auf einen dieser Termine wurde schon geantwortet.',
  OPTION_IS_CHOSEN:
    'Dieser Termin ist festgelegt. Öffne die Umfrage erst wieder, dann kannst du ihn ändern.',
  UNKNOWN_OPTION: 'Diesen Termin gibt es in der Umfrage nicht mehr. Bitte lade sie neu.',
  NO_OPTIONS_LEFT: 'Mindestens ein Termin muss bleiben.',
  TOO_MANY_OPTIONS: 'Mehr als 50 Termine gehen nicht.',
  TOO_MANY_ANSWERS: 'Diese Terminumfrage hat schon 200 Antworten, mehr gehen nicht.',
  PAST_DATE: 'Ein Datum liegt in der Vergangenheit.',
  TOO_FAR_AHEAD: 'Ein Datum liegt mehr als zwei Jahre in der Zukunft.',
  NAME_REQUIRED: 'Bitte gib deinen Namen an.',
};

/** A rule said no. The message is for the person. */
export class PollError extends Error {
  constructor(readonly code: SchedulePollErrorCode) {
    super(MESSAGES[code]);
    this.name = 'PollError';
  }

  /** Written for the person, unlike the `message` of an unexpected error. */
  get userText(): string {
    return MESSAGES[this.code];
  }
}
