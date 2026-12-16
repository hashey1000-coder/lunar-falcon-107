const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Serialises calls and keeps at least `gapMs` between their starts: one pacer
 * per host, so requests to a host are sequential and spaced out, while
 * different hosts can run side by side.
 */
export function makePacer(gapMs: number) {
  let last = 0;
  let chain: Promise<unknown> = Promise.resolve();
  let count = 0;
  const run = <T>(fn: () => Promise<T>): Promise<T> => {
    const p = chain.then(async () => {
      const wait = last + gapMs - Date.now();
      if (wait > 0) await sleep(wait);
      last = Date.now();
      count++;
      return fn();
    });
    chain = p.catch(() => undefined);
    return p;
  };
  // A live getter (Object.assign would copy the value once).
  return Object.defineProperty(run, "count", { get: () => count }) as typeof run & { readonly count: number };
}
