import { Injectable, type OnApplicationShutdown } from "@nestjs/common";
import { PrismaPg } from "@prisma/adapter-pg";
import { env } from "./env";
import { PrismaClient } from "./generated/prisma/client";

// Money fits easily in a JavaScript number: 2^53 of 1/10,000 dollar is over 900 billion dollars.
(BigInt.prototype as unknown as { toJSON(): number }).toJSON = function (
  this: bigint,
) {
  return Number(this);
};

@Injectable()
export class Db extends PrismaClient implements OnApplicationShutdown {
  constructor() {
    super({ adapter: new PrismaPg({ connectionString: env.DATABASE_URL }) });
  }
  onApplicationShutdown() {
    return this.$disconnect();
  }

  /** Adds one line to the user's activity log. */
  log(userId: string, text: string, href?: string, disputeId?: string) {
    return this.event.create({ data: { userId, text, href, disputeId } });
  }
}
