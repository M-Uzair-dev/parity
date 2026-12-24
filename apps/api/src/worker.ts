import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from "@nestjs/common";
import { Worker as BullWorker, type Job } from "bullmq";
import { SESSION_DAYS } from "./auth/auth.controller";
import { BillsService } from "./bills/bills.service";
import { ContractsService } from "./contracts/contracts.service";
import { Db } from "./db";
import { DisputeRunner } from "./disputes/dispute-runner.service";
import { onError } from "./errors";
import { Queue, QUEUE, redis, type DisputeEvent, type Jobs } from "./queue";

const DAY = 86_400_000;

/** Does the slow work. Every job may run twice without harm, because a crash makes that happen. */
@Injectable()
export class Worker implements OnApplicationBootstrap, OnApplicationShutdown {
  private log = new Logger("Worker");
  private worker?: BullWorker;
  private connection = redis();

  constructor(
    @Inject(Db) private db: Db,
    @Inject(Queue) private queue: Queue,
    @Inject(ContractsService) private contracts: ContractsService,
    @Inject(BillsService) private bills: BillsService,
    @Inject(DisputeRunner) private disputes: DisputeRunner,
  ) {}

  async onApplicationBootstrap() {
    this.worker = new BullWorker(QUEUE, (job) => this.run(job), {
      connection: this.connection,
      concurrency: 3,
      // Free-tier limits are per minute, and other projects may share the key.
      limiter: { max: 12, duration: 60_000 },
      // With a short lock, work cut off by a crash is picked up again within about 25 seconds.
      lockDuration: 15_000,
      stalledInterval: 10_000,
    });
    this.worker.on("error", onError);
    await this.resume();
    await this.deleteOldGuests();
  }

  async onApplicationShutdown() {
    await this.worker?.close();
    this.connection.disconnect();
  }

  private async run(job: Job) {
    try {
      await this.work(job);
    } catch (e) {
      const attempt = job.attemptsMade + 1;
      const message = e instanceof Error ? e.message.slice(0, 300) : e;
      this.log.warn(`${job.name} failed on try ${attempt}: ${message}`);

      const isLastTry = attempt >= (job.opts.attempts ?? 1);
      if (!isLastTry || job.name === "remind") throw e;
      await this.giveUp(job);
    }
  }

  private async work({ name, data }: Job) {
    switch (name as keyof Jobs) {
      case "read":
        return this.contracts.read(data.fileId);
      case "match":
        return this.bills.match(data.billId);
      case "dispute":
        return this.disputes.handle(data.disputeId, data.event);
      case "remind":
        return this.disputes.remind(data.disputeId, data.sentAt);
    }
  }

  /** Out of tries: leaves the user with something they can act on. */
  private async giveUp({ name, data }: Job) {
    switch (name as keyof Jobs) {
      case "read":
        return this.contracts.readFailed(
          data.fileId,
          "The AI is not available right now. Try again in a few minutes.",
        );
      case "match":
        return this.bills.saveSuggestions(data.billId, {});
      case "dispute":
        return this.disputes.handleWithoutAi(data.disputeId, data.event);
    }
  }

  /** Picks up anything that was saved but never finished, for example because the server stopped. */
  private async resume() {
    const [files, bills, disputes] = await Promise.all([
      this.db.contractFile.findMany({
        where: { status: "reading" },
        select: { id: true },
      }),
      this.db.bill.findMany({
        where: { status: "checking" },
        select: { id: true },
      }),
      this.db.dispute.findMany({
        where: { status: { in: ["drafting", "reviewing_reply"] } },
        select: { id: true, pending: true },
      }),
    ]);

    for (const { id } of files) {
      await this.queue.add("read", id, { fileId: id });
    }
    for (const { id } of bills) {
      await this.bills.proceed(id);
    }
    for (const { id, pending } of disputes) {
      const event = pending as DisputeEvent | null;
      if (!event?.eventId) continue;
      await this.queue.add("dispute", event.eventId, { disputeId: id, event });
    }
  }

  private async deleteOldGuests() {
    const maxAge = (SESSION_DAYS + 1) * DAY;
    await this.db.user.deleteMany({
      where: {
        isGuest: true,
        createdAt: { lt: new Date(Date.now() - maxAge) },
      },
    });
  }
}
