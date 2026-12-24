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
import { DisputesService } from "./disputes/disputes.service";
import { onError } from "./errors";
import { Queue, QUEUE, redis, type DisputeEvent, type Jobs } from "./queue";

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
    @Inject(DisputesService) private disputes: DisputesService,
  ) {}

  async onApplicationBootstrap() {
    // Free-tier limits are per minute, and other projects may share the key.
    // The short lock means work cut off by a crash is picked up again within about 25 seconds.
    this.worker = new BullWorker(QUEUE, (job) => this.run(job), {
      connection: this.connection,
      concurrency: 3,
      limiter: { max: 12, duration: 60_000 },
      lockDuration: 15_000,
      stalledInterval: 10_000,
    });
    this.worker.on("error", onError);
    await this.resume();
  }
  async onApplicationShutdown() {
    await this.worker?.close();
    this.connection.disconnect();
  }

  private async run(job: Job) {
    const last = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
    try {
      switch (job.name as keyof Jobs) {
        case "read":
          return await this.contracts.read(job.data.fileId);
        case "match":
          return await this.bills.match(job.data.billId);
        case "dispute":
          return await this.disputes.handle(job.data.disputeId, job.data.event);
        case "remind":
          return await this.disputes.remind(
            job.data.disputeId,
            job.data.sentAt,
          );
      }
    } catch (e) {
      this.log.warn(
        `${job.name} failed on try ${job.attemptsMade + 1}: ${e instanceof Error ? e.message.slice(0, 300) : e}`,
      );
      if (!last) throw e;
      // out of tries: leave the user with something they can act on
      switch (job.name as keyof Jobs) {
        case "read":
          return this.contracts.readFailed(
            job.data.fileId,
            "The AI is not available right now. Try again in a few minutes.",
          );
        case "match":
          return void (await this.bills.matched(job.data.billId, {}));
        case "dispute":
          return this.disputes.handle(job.data.disputeId, job.data.event, true);
        default:
          throw e;
      }
    }
  }

  /** Picks up anything that was saved but never queued, and clears out old guests. */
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
    for (const f of files) await this.queue.add("read", f.id, { fileId: f.id });
    for (const b of bills) await this.bills.proceed(b.id);
    for (const d of disputes) {
      const event = d.pending as DisputeEvent | null;
      if (event?.eventId)
        await this.queue.add("dispute", event.eventId, {
          disputeId: d.id,
          event,
        });
    }
    await this.db.user.deleteMany({
      where: {
        isGuest: true,
        createdAt: {
          lt: new Date(Date.now() - (SESSION_DAYS + 1) * 86_400_000),
        },
      },
    });
  }
}
