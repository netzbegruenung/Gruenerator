/**
 * Keeps the token of the link that confirms a sender out of error reports. The
 * login redirect carries it percent-encoded, once or twice. The twin of the
 * pattern in `apps/api/utils/redactLinkTokens.ts`.
 */
const TOKEN = /(bestaetigen(?:=|%(?:25)*3D))[A-Za-z0-9_-]+/gi;

/**
 * Over the whole event: url, referrer, breadcrumbs and spans alike. The SDK's own
 * metadata is never sent and holds live scopes, whose console breadcrumbs may be
 * cyclic: serializing it would throw and Sentry would drop the event.
 */
export const redactConfirmToken = <T extends object>(event: T): T => {
  const { sdkProcessingMetadata, ...rest } = event as T & { sdkProcessingMetadata?: unknown };
  const clean = JSON.parse(JSON.stringify(rest).replace(TOKEN, '$1[token]')) as T;
  return sdkProcessingMetadata ? { ...clean, sdkProcessingMetadata } : clean;
};
