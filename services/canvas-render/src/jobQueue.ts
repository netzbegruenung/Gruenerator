/**
 * Runs render jobs strictly one after another, with a cap on how many may be
 * in the service at once (the one running plus those waiting).
 *
 * Why the cap: a waiting request holds its socket and its parsed body (up to
 * 5 MiB). Without a bound, a burst of mail sends would pile up in memory and
 * each one would wait longer than the API's timeout anyway. A full queue
 * answers at once, and the API reports "busy" instead of hanging.
 *
 * Why the signal: a caller that has gone away (the API timed out, the person
 * closed the tab) no longer wants its pictures. Its job is skipped when its
 * turn comes. A job already inside Chromium cannot be cancelled; the job
 * timeout bounds it.
 */

export class QueueFullError extends Error {
  constructor(max: number) {
    super(`render queue is full (${max} jobs)`);
    this.name = 'QueueFullError';
  }
}

export class JobAbortedError extends Error {
  constructor() {
    super('caller went away before the job started');
    this.name = 'JobAbortedError';
  }
}

export class JobQueue {
  #tail: Promise<void> = Promise.resolve();
  #size = 0;

  constructor(private readonly maxSize: number) {}

  /** Jobs in the service: the one running plus those waiting. */
  get size(): number {
    return this.#size;
  }

  run<T>(job: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    if (this.#size >= this.maxSize) return Promise.reject(new QueueFullError(this.maxSize));
    this.#size += 1;
    const start = (): Promise<T> =>
      signal?.aborted ? Promise.reject(new JobAbortedError()) : job();
    const result = this.#tail.then(start);
    this.#tail = result.then(
      () => this.#settle(),
      () => this.#settle()
    );
    return result;
  }

  /** Resolves `true` once every job has settled, `false` if `timeoutMs` passed first. */
  async drain(timeoutMs: number): Promise<boolean> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<false>((resolve) => {
      timer = setTimeout(() => resolve(false), timeoutMs);
    });
    try {
      // A job queued while draining extends the tail; wait for that one too.
      while (this.#size > 0) {
        const done = await Promise.race([this.#tail.then(() => true), timeout]);
        if (!done) return false;
      }
      return true;
    } finally {
      clearTimeout(timer);
    }
  }

  #settle(): void {
    this.#size -= 1;
  }
}
