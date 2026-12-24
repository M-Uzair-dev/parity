import { Injectable, type OnApplicationShutdown } from "@nestjs/common";
import { Queue as BullQueue } from "bullmq";
import { Redis } from "ioredis";
import { env } from "./env";
import { onError } from "./errors";

/** Something that wakes the dispute agent. */
export type DisputeEvent = { eventId: string } & (
  | { type: "created" }
  | { type: "follow_up" }
  | { type: "rewrite"; note: string }
  | { type: "reply"; messageId: string }
  | { type: "credit_missing"; billNumber: string; found: number }
);

/** Every kind of background job, with the data it needs. */
export type Jobs = {
  read: { fileId: string };
  match: { billId: string };
  dispute: { disputeId: string; event: DisputeEvent };
  remind: { disputeId: string; sentAt: string };
};

export const QUEUE = "parity";

/** Waits for Redis to come back instead of giving up on a command. */
export const redis = () =>
  new Redis(env.REDIS_URL, { maxRetriesPerRequest: null }).on("error", onError);

@Injectable()
export class Queue implements OnApplicationShutdown {
  private connection = redis();
  private queue = new BullQueue(QUEUE, { connection: this.connection }).on(
    "error",
    onError,
  );

  /** The same id is never queued twice, so asking again after a restart is safe. */
  async add<N extends keyof Jobs>(
    name: N,
    id: string,
    data: Jobs[N],
    delay = 0,
  ) {
    await this.queue.add(name, data, {
      jobId: `${name}-${id}`,
      delay,
      attempts: 5,
      backoff: { type: "exponential", delay: 4000 },
      removeOnComplete: true,
      removeOnFail: true,
    });
  }

  async onApplicationShutdown() {
    await this.queue.close();
    this.connection.disconnect();
  }
}
