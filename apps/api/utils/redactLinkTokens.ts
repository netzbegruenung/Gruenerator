/**
 * A Terminumfrage opens with the token in its link alone, and so does a calendar
 * feed, so no log may keep them. Neither may a Mail-Eingang link: its slug is
 * made of the mail's subject, and `bestaetigen` is the token that confirms a
 * sender. Referrers may carry both percent-encoded.
 */
const MAIL_SLUG =
  /((?:\/|%2F)(?:mail-inbox(?:\/|%2F)messages|mail-eingang)(?:\/|%2F))(?!:)(?:(?!%2F|%3F|%23|%26)[^/?#&\s"'\\])+/gi;

export const redactLinkTokens = (text: string): string =>
  text
    .replace(MAIL_SLUG, '$1[mail]')
    .replace(/(bestaetigen(?:=|%3D))[A-Za-z0-9_-]+/gi, '$1[token]')
    .replace(/(\/termine\/|\/schedule-polls\/shared\/)[a-f0-9]{32}/g, '$1[token]')
    .replace(/(\/calendar\/feed\/)[A-Za-z0-9_-]{20,}/gi, '$1[token]');
