import { afterComposerShell } from '@gruenerator/chat';

import { homePath, isWorkplaceSurface } from './startpage';

// This runs before the router: `/` still has to lead a signed-in person to their
// start page (HomeRedirect).
const { pathname } = window.location;
const target = pathname === '/' ? homePath() : pathname;

/**
 * Settles once the first screen stands. On `/start` that is the composer shell
 * (ChatInner), or four seconds: chunks nobody sees yet wait for it, so they do
 * not take the bandwidth from it on a slow line (#5891). Other pages do not wait.
 */
export const firstScreen: Promise<void> = isWorkplaceSurface(target)
  ? afterComposerShell()
  : Promise.resolve();
