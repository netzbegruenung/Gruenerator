/** What the router answers when a request is refused. The message is shown to the person. */
export class CalendarError extends Error {
  constructor(
    readonly status: 400 | 403 | 404 | 409,
    /** Written for the person; never pass a foreign error's text in here. */
    readonly userMessage: string
  ) {
    super(userMessage);
  }
}
