import { Logger } from "@nestjs/common";

/** The same error is written once in this time, with a count of the ones left out. */
const QUIET_MS = 30_000;
/** This many errors in this time is a loop, not an outage. */
const FLOOD_ERRORS = 100;
const FLOOD_MS = 10_000;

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
  let stopped = false;
  // Errors in the current ten seconds
  let periodStart = 0;
  let errorsInPeriod = 0;
  // The last error that was written, and its repeats since then
  let lastMessage = "";
  let lastWrittenAt = 0;
  let hiddenRepeats = 0;

  return ({ message }: Error) => {
    if (stopped) return;
    const time = now();

    if (time - periodStart > FLOOD_MS) {
      periodStart = time;
      errorsInPeriod = 0;
    }
    errorsInPeriod++;
    if (errorsInPeriod > FLOOD_ERRORS) {
      stopped = true;
      report(
        `Stopping: more than ${FLOOD_ERRORS} errors in ${FLOOD_MS / 1000} seconds. Last one: ${message}`,
      );
      stop();
      return;
    }

    const isRepeat = message === lastMessage;
    if (isRepeat && time - lastWrittenAt < QUIET_MS) {
      hiddenRepeats++;
      return;
    }

    const repeats =
      isRepeat && hiddenRepeats ? ` (${hiddenRepeats} more times)` : "";
    report(message + repeats);
    lastMessage = message;
    lastWrittenAt = time;
    hiddenRepeats = 0;
  };
}

/** One guard for the whole program, so errors from every connection count together. */
export const onError = errorGuard();
