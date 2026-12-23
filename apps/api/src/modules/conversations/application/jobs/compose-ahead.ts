/** Waits outside any transaction; a fake one in tests. */
export type Wait = (ms: number) => Promise<void>;

/** How often she looks whether he wrote again while her answer is being written. */
const LOOK_EVERY_MS = 3_000;

/**
 * Her answer written during the usual wait (Charles, 23/12/2026). While the engine thinks, she looks whether the turn
 * still stands: if he wrote again, this answer is given up at once (`null`) so that the next job, queued behind this
 * one on his conversation, starts without waiting for it. Once written, it is held until the usual wait is over.
 */
export async function composeAhead<T>(input: {
  readonly compose: (abandoned: AbortSignal) => Promise<T>;
  /** The turn still stands: he did not write again, no gate closed. */
  readonly stands: () => Promise<boolean>;
  /** What is left of the usual wait, read once the answer is written. */
  readonly waitLeftMs: () => number;
  readonly wait: Wait;
}): Promise<T | null> {
  const abandon = new AbortController();
  // A read that fails says nothing about him: the write transaction checks again before anything is kept.
  const stands = (): Promise<boolean> => input.stands().catch(() => true);
  const composing = input.compose(abandon.signal).then((result) => ({ done: true as const, result }));
  for (;;) {
    const first = await Promise.race([
      composing,
      input.wait(LOOK_EVERY_MS).then(() => ({ done: false as const })),
    ]);
    if (first.done) {
      for (let left = input.waitLeftMs(); left > 0; left -= LOOK_EVERY_MS) {
        await input.wait(Math.min(left, LOOK_EVERY_MS));
        if (!(await stands())) return null;
      }
      return first.result;
    }
    if (!(await stands())) {
      abandon.abort();
      // Nobody waits for it any more: its failure, if any, is no one's.
      composing.catch(() => undefined);
      return null;
    }
  }
}
