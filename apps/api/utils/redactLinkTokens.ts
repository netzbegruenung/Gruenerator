/**
 * A Terminumfrage opens with the token in its link alone, and so does a calendar
 * feed, so no log may keep them. Nor `bestaetigen`, the token in a Mail-Eingang
 * link that confirms a sender. Referrers may carry it percent-encoded, once or twice.
 */
export const redactLinkTokens = (text: string): string =>
  text
    .replace(/(bestaetigen(?:=|%(?:25)*3D))[A-Za-z0-9_-]+/gi, '$1[token]')
    .replace(/(\/termine\/|\/schedule-polls\/shared\/)[a-f0-9]{32}/g, '$1[token]')
    .replace(/(\/calendar\/feed\/)[A-Za-z0-9_-]{20,}/gi, '$1[token]');
