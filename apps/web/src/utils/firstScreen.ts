import { afterComposerShell } from '@gruenerator/chat';

/**
 * Settles once the first screen stands. On `/start` that is the composer shell
 * (ChatInner), or four seconds: chunks nobody sees yet wait for it, so they do
 * not take the bandwidth from it on a slow line (#5891). Other pages do not wait.
 */
export const firstScreen: Promise<void> = /^\/start(\/|$)/.test(window.location.pathname)
  ? afterComposerShell()
  : Promise.resolve();
