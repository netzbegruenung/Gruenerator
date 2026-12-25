import { type ClientPlatform } from '@gruenerator/contracts';

/**
 * Whether a turn may carry the site tools at all; `isUserSitesEntitled` still decides whether the
 * person gets them. The web has the editor and gets them everywhere. The app has no site editor,
 * so it gets them only in its site creator, which hands the finished draft to the web editor.
 */
export function sitesToolsAllowed(
  clientPlatform: ClientPlatform | null | undefined,
  siteCreate: boolean | null | undefined
): boolean {
  if (clientPlatform === 'web') return true;
  return clientPlatform === 'app' && siteCreate === true;
}
