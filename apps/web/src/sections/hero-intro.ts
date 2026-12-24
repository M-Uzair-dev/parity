/** How far the opening of the hero has come. Everything is a share from 0 to 1, except the total. */
export type Look = {
  card: number;
  band: number;
  marks: number[];
  total: number;
  tabs: number;
};

/** Seconds. The bill arrives on one clock, and the show runs on a second one that can wait for its audience. */
const CARD = 1.1,
  LEAD = 0.9;
/** The lens takes MOVE to reach a line and stays HOLD on it, long enough to read the agreed price. */
const DROP = 1,
  HOLD = 1.15,
  MOVE = 0.8;
const POP = 0.5,
  COUNT = 0.9,
  TABS = 1.1;
/** Frames longer than SLOW add up, quick ones pay it back, and past PATIENCE the opening is given up. */
const SLOW = 0.08,
  PATIENCE = 1;
/** How many lines above the first one the lens comes from. */
const ABOVE = 7;

const share = (time: number, start: number, length: number) =>
  Math.min(Math.max((time - start) / length, 0), 1);
const settle = (t: number) => (t >= 1 ? 1 : 1 - 2 ** (-10 * t));
const glide = (t: number) => t * t * t * (t * (6 * t - 15) + 10);
/** Goes a little too far and comes back, like something pressed onto paper. */
const pop = (t: number) =>
  t <= 0 ? 0 : 1 + 2.9 * (t - 1) ** 3 + 1.9 * (t - 1) ** 2;

/**
 * The opening: the bill arrives unchecked, the lens reads it line by line, and each line is marked as the lens passes.
 * `amounts` is what each line adds to the total, and `rest` is the line where the lens stays.
 * `unseen` is what the lines that are not shown add, once the lens has left the last one.
 */
export function heroIntro(amounts: number[], rest: number, unseen = 0) {
  const last = amounts.length - 1,
    seen: (number | null)[] = amounts.map(() => null);
  const lastRead = DROP + last * (HOLD + MOVE) + HOLD,
    swept = lastRead + MOVE,
    end = swept + TABS;
  let arrived = 0,
    time = 0,
    late = 0,
    landed: number | null = null;

  return {
    /** The show waits while `watched` is false. Returns false when there is nothing to do but wait. */
    advance(passed: number, watched = true) {
      // a hidden page pauses the opening instead of jumping ahead
      const seconds = Math.min(passed, 0.05);
      late = Math.max(
        late + (passed > SLOW ? Math.min(passed, 0.4) : -0.05),
        0,
      );
      if (late > PATIENCE) this.skip();
      const waiting = !watched && time === 0;
      arrived += seconds;
      if (!waiting && arrived > LEAD) time += Math.min(seconds, arrived - LEAD);
      if (time > lastRead - HOLD / 2) this.reach(last);
      return !waiting || arrived < CARD;
    },
    /** The line the lens should be on, between lines while it moves. Null until it drops. */
    line() {
      if (time === 0) return null;
      if (time < DROP) return -ABOVE * (1 - glide(time / DROP));
      if (time >= lastRead)
        return last + (rest - last) * glide(share(time, lastRead, MOVE));
      const since = time - DROP,
        line = Math.floor(since / (HOLD + MOVE));
      return line + glide(share(since - line * (HOLD + MOVE), HOLD, MOVE));
    },
    /** Tells the opening where the lens really is, so marks appear under it and never before. */
    reach(line: number) {
      if (line > -0.6) landed ??= time;
      seen.forEach((at, i) => {
        if (at === null && line >= i - 0.12) seen[i] = time;
      });
    },
    look: (): Look => ({
      card: settle(share(arrived, 0, CARD)),
      band: landed === null ? 0 : glide(share(time, landed, 0.25)),
      marks: seen.map((at) => (at === null ? 0 : pop(share(time, at, POP)))),
      total:
        Math.round(
          seen.reduce<number>(
            (sum, at, i) =>
              sum +
              (at === null ? 0 : amounts[i]! * settle(share(time, at, COUNT))),
            unseen * settle(share(time, lastRead, COUNT)),
          ) / 100,
        ) * 100,
      tabs: settle(share(time, swept, TABS)),
    }),
    /** Hands the lens over at once. Lines it had not reached are marked together. */
    finish() {
      time = Math.max(time, swept);
      this.reach(last);
    },
    /** Goes straight to the finished bill. */
    skip() {
      time = end;
      arrived = Math.max(arrived, CARD);
      this.reach(last);
    },
    swept: () => time >= swept,
    done: () => time >= end && arrived >= CARD,
  };
}
