import { Logger } from "@nestjs/common";

/** The same error is written once in this time, with a count of the ones left out. */
const QUIET = 30_000;
/** This many errors in this time is a loop, not an outage. */
const FLOOD = 100,
  FLOOD_TIME = 10_000;

const log = new Logger("Queue");

/**
 * Handles background errors without filling the disk. A broken connection can fail thousands of times a second,
 * so repeats are counted instead of written, and a program that only produces errors is stopped.
 */
export function errorGuard({
  report = (line: string) => log.error(line),
  stop = (): void => process.exit(1),
  now = Date.now,
} = {}) {
  let last = "",
    written = 0,
    hidden = 0,
    since = 0,
    count = 0,
    stopped = false;
  return (error: Error) => {
    if (stopped) return;
    const at = now();
    if (at - since > FLOOD_TIME) {
      since = at;
      count = 0;
    }
    if (++count > FLOOD) {
      stopped = true;
      report(
        `Stopping: more than ${FLOOD} errors in ${FLOOD_TIME / 1000} seconds. Last one: ${error.message}`,
      );
      return stop();
    }
    if (error.message === last && at - written < QUIET) {
      hidden++;
      return;
    }
    report(
      error.message === last && hidden
        ? `${error.message} (${hidden} more times)`
        : error.message,
    );
    last = error.message;
    written = at;
    hidden = 0;
  };
}

/** One guard for the whole program, so errors from every connection count together. */
export const onError = errorGuard();
