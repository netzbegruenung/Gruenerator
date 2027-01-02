/** Without a shell (another page, a slow chunk) nobody waits longer than this. */
const MAX_WAIT_MS = 4000;

let markPainted: () => void = () => undefined;
const painted = new Promise<void>((resolve) => {
  markPainted = resolve;
});

/** Called by the first composer that is on screen, shell or real. */
export const composerShellPainted = (): void => {
  requestAnimationFrame(() => markPainted());
};

/**
 * Resolves once the composer shell is on screen. Heavy chunks of the start page
 * wait for it: on a slow line they would share the bandwidth with the shell and
 * hold it back for seconds.
 */
export const afterComposerShell = (): Promise<void> =>
  Promise.race([painted, new Promise<void>((resolve) => setTimeout(resolve, MAX_WAIT_MS))]);
