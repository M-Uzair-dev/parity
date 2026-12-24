import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { JwtModule } from "@nestjs/jwt";
import { AuthController, SESSION_DAYS } from "./auth/auth.controller";
import { AuthGuard } from "./auth/guard";
import { BillsController } from "./bills/bills.controller";
import { BillViewsService } from "./bills/bill-views.service";
import { BillsService } from "./bills/bills.service";
import { ContractsController } from "./contracts/contracts.controller";
import { ContractsService } from "./contracts/contracts.service";
import { DashboardController } from "./dashboard.controller";
import { Db } from "./db";
import { DisputeAgent } from "./disputes/agent";
import { DisputeRunner } from "./disputes/dispute-runner.service";
import { DisputesController } from "./disputes/disputes.controller";
import { DisputesService } from "./disputes/disputes.service";
import { env } from "./env";
import { HealthController } from "./health.controller";
import { Queue } from "./queue";
import { Worker } from "./worker";

// tsx does not emit constructor types, so every dependency is named with @Inject.
@Module({
  imports: [
    JwtModule.register({
      secret: env.JWT_SECRET,
      signOptions: { expiresIn: `${SESSION_DAYS}d` },
    }),
  ],
  controllers: [
    HealthController,
    AuthController,
    DashboardController,
    ContractsController,
    BillsController,
    DisputesController,
  ],
  providers: [
    Db,
    Queue,
    Worker,
    ContractsService,
    BillsService,
    BillViewsService,
    DisputesService,
    DisputeRunner,
    DisputeAgent,
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
export class AppModule {}
