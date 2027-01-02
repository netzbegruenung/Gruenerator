/**
 * Keeps the token of the link that confirms a sender out of error reports. The
 * login redirect carries it percent-encoded, once or twice. The twin of the
 * pattern in `apps/api/utils/redactLinkTokens.ts`.
 */
const TOKEN = /(bestaetigen(?:=|%(?:25)*3D))[A-Za-z0-9_-]+/gi;

/** Over the whole event: url, referrer, breadcrumbs and spans alike. */
export const redactConfirmToken = <T>(event: T): T =>
  JSON.parse(JSON.stringify(event).replace(TOKEN, '$1[token]')) as T;
