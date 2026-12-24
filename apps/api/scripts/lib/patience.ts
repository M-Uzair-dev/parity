const TRIES = 4;
const FIRST_WAIT = 4000;

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Starts one item every `gap` milliseconds, to stay inside the free tier. */
export function spaced<T>(
  items: T[],
  gap: number,
  run: (item: T) => Promise<void>,
): Promise<void[]> {
  return Promise.all(
    items.map(async (item, index) => {
      await pause(index * gap);
      return run(item);
    }),
  );
}

/** Four tries, as in the app: the free service is sometimes too busy to answer. */
export async function patient<T>(run: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await run();
    } catch (error) {
      if (attempt === TRIES) throw error;
      await pause(FIRST_WAIT * 2 ** (attempt - 1));
    }
  }
}
