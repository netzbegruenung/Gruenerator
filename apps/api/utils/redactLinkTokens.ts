/** A Terminumfrage opens with the token in its link alone, so no log may keep it. */
export const redactLinkTokens = (text: string): string =>
  text.replace(/(\/termine\/|\/schedule-polls\/shared\/)[a-f0-9]{32}/g, '$1[token]');
