export function waitAtMost(
  work: Promise<unknown>,
  ms: number,
): Promise<unknown> {
  let timer: ReturnType<typeof setTimeout> | undefined;

  // Constraint: the timer never outlives the race.
  return Promise.race([
    work,
    new Promise((resolve) => {
      timer = setTimeout(resolve, ms);
    }),
  ]).finally(() => {
    clearTimeout(timer);
  });
}

export interface Deadline {
  signal: AbortSignal;
  clear: () => void;
}

export function deadlineIn(ms: number): Deadline {
  const abort = new AbortController();

  const timer = setTimeout(() => {
    abort.abort();
  }, ms);

  return {
    signal: abort.signal,
    clear: () => {
      clearTimeout(timer);
    },
  };
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
