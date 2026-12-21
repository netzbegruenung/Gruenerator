/** The answer as plain text, for the clipboard and screen readers: without the source markers `[1]`. */
export const withoutMarkers = (text: string) => text.replace(/\s?\[\d+\]/g, '').trim();

/**
 * What „Einfacher erklären“ puts into the conversation. `visitorFetch` recognises it and sends the
 * question before it once more, flagged `simple`, instead of these words as a question.
 */
export const SIMPLER_PROMPT = 'Kannst du das einfacher erklären?';
