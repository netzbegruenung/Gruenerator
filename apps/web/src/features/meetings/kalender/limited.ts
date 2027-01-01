/** Lets `max` calls of `run` go at a time; the others wait their turn. */
export function limited<A extends unknown[], R>(
  max: number,
  run: (...args: A) => Promise<R>
): (...args: A) => Promise<R> {
  let running = 0;
  const waiting: (() => void)[] = [];
  return async (...args) => {
    if (running >= max) await new Promise<void>((resolve) => waiting.push(resolve));
    else running += 1;
    try {
      return await run(...args);
    } finally {
      // The place goes to the next one as it is.
      const next = waiting.shift();
      if (next) next();
      else running -= 1;
    }
  };
}
