/**
 * Android's hardware back for a page that must flush before it is torn down
 * (an open text edit, unacknowledged collab updates — #4403).
 *
 * While the page has announced `CLOSE_HANDLER`, back asks it with
 * `REQUEST_CLOSE` and the screen closes on the page's `CLOSE`. The deadline
 * covers a page that never answers (an older deploy, a hung flush), and a
 * second press closes at once: back must never trap the user.
 */
export function createCloseRequest({ close, timeoutMs }: { close: () => void; timeoutMs: number }) {
  let requestClose: (() => void) | null = null;
  let pageHandles = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let closed = false;

  function cancelTimer() {
    if (timer === null) return;
    clearTimeout(timer);
    timer = null;
  }

  // Every exit goes through here: a late `CLOSE` after the deadline already
  // closed would pop the screen below as well.
  function finish() {
    cancelTimer();
    if (closed) return;
    closed = true;
    close();
  }

  return {
    /** Wires up the WebView that asks the page; returns the detach. */
    attach(fn: () => void): () => void {
      requestClose = fn;
      return () => {
        if (requestClose === fn) requestClose = null;
      };
    },
    setPageHandles(active: boolean) {
      pageHandles = active;
    },
    /** For `hardwareBackPress`: true when the press is handled here. */
    onHardwareBack(): boolean {
      if (timer !== null) {
        finish();
        return true;
      }
      if (!pageHandles) return false;
      // No WebView to ask (not mounted yet, or gone): back must still leave.
      if (requestClose === null) {
        finish();
        return true;
      }
      requestClose();
      timer = setTimeout(finish, timeoutMs);
      return true;
    },
    /** The page answered by going back to the page before it: nothing closes. */
    onPageMoved: cancelTimer,
    /** The page's `CLOSE`. */
    onPageClose: finish,
    dispose: cancelTimer,
  };
}
