/**
 * Time a turn spends waiting for a person (a connector's question, see
 * mcpElicitationBroker.ts). Every clock over the turn measures work, so this
 * time must not count: without it a 30 s call limit would cut off the form
 * somebody is still filling in. The wait itself is bounded by the broker.
 */
export interface PersonWait {
  /** Start a wait; call the result when it is over. Waits may overlap. */
  begin: () => () => void;
  /** Total time waited so far, including a wait still open. */
  waitedMs: () => number;
  /** Runs at the start of each wait, to stretch what expires outside this process. */
  onBegin: (listener: () => void) => void;
}

export function createPersonWait(): PersonWait {
  let open = 0;
  let openedAt = 0;
  let closedMs = 0;
  const listeners: Array<() => void> = [];
  return {
    begin() {
      if (open++ === 0) openedAt = Date.now();
      for (const listener of listeners) listener();
      let ended = false;
      return () => {
        if (ended) return;
        ended = true;
        if (--open === 0) closedMs += Date.now() - openedAt;
      };
    },
    waitedMs: () => closedMs + (open > 0 ? Date.now() - openedAt : 0),
    onBegin: (listener) => {
      listeners.push(listener);
    },
  };
}

const MIN_REARM_MS = 250;

/** `setTimeout` that does not count time spent waiting for a person. */
export function startWorkTimer(
  ms: number,
  wait: PersonWait | null | undefined,
  onExpire: () => void
): { clear: () => void } {
  const startedAt = Date.now();
  const waitedBefore = wait?.waitedMs() ?? 0;
  let timer: NodeJS.Timeout;
  const arm = (delay: number): void => {
    timer = setTimeout(() => {
      const waited = (wait?.waitedMs() ?? 0) - waitedBefore;
      const left = ms - (Date.now() - startedAt - waited);
      if (waited > 0 && left > 0) arm(Math.max(left, MIN_REARM_MS));
      else onExpire();
    }, delay);
    timer.unref?.();
  };
  arm(ms);
  return { clear: () => clearTimeout(timer) };
}
