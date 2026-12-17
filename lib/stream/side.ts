// Values pushed from callbacks (the agent's activity, Task 29), read alongside an async stream (the reply's checked statements),
// in the order they happened. The queue is private to one request.

export type SideChannel<T> = { push: (x: T) => void; drain: () => T[]; wait: () => Promise<void> };

export function sideChannel<T>(): SideChannel<T> {
  // ponytail: a private queue, emptied by drain(); one reader per request.
  const items: T[] = [];
  let wake: (() => void) | null = null;
  return {
    push(x) {
      items.push(x);
      const w = wake;
      wake = null;
      w?.();
    },
    drain: () => items.splice(0),
    wait: () => (items.length > 0 ? Promise.resolve() : new Promise<void>((r) => (wake = r))),
  };
}

/** `main`'s values, with whatever was pushed to `side` sent as soon as it arrives. Ends when `main` ends, after a last drain. */
export async function* withSide<T, S>(main: AsyncIterable<T>, side: SideChannel<S>): AsyncGenerator<{ main: T } | { side: S }> {
  const it = main[Symbol.asyncIterator]();
  let next: Promise<IteratorResult<T>> | null = null;
  try {
    for (;;) {
      for (const s of side.drain()) yield { side: s };
      next ??= it.next();
      const won = await Promise.race([next.then((r) => ({ r })), side.wait().then(() => null)]);
      if (won === null) continue; // something was pushed: send it, keep waiting on the same next()
      next = null;
      if (won.r.done) break;
      yield { main: won.r.value };
    }
    for (const s of side.drain()) yield { side: s };
  } finally {
    if (next === null) await it.return?.(undefined);
  }
}
