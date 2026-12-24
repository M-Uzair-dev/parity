import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Put,
} from "@nestjs/common";
import { z } from "zod";
import type { User } from "../generated/prisma/client";
import { check, CurrentUser } from "../http";
import { DisputesService } from "./disputes.service";

const Email = z.object({
  subject: z.string().trim().min(1, "Add a subject").max(300),
  body: z.string().trim().min(1, "The email is empty").max(20_000),
});
const Rewrite = Email.extend({
  note: z.string().trim().min(1, "Say what should change").max(1000),
});
const Amount = z.object({ amount: z.string().max(30) });
const Restore = z.object({ draftId: z.string() });
const Reply = z.object({
  body: z.string().trim().min(2, "Paste the reply first").max(20_000),
});
const Findings = z.object({
  findingIds: z.array(z.string()).min(1).max(20_000),
  excluded: z.boolean(),
});

@Controller()
export class DisputesController {
  constructor(@Inject(DisputesService) private disputes: DisputesService) {}

  @Post("bills/:id/dispute")
  create(@CurrentUser() user: User, @Param("id") id: string) {
    return this.disputes.create(user.id, id);
  }

  @Get("disputes")
  list(@CurrentUser() user: User) {
    return this.disputes.list(user.id);
  }

  @Get("disputes/:id")
  get(@CurrentUser() user: User, @Param("id") id: string) {
    return this.disputes.get(user.id, id);
  }

  @Put("disputes/:id/draft")
  @HttpCode(204)
  save(
    @CurrentUser() user: User,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.disputes.saveDraft(user.id, id, check(Email, body));
  }

  @Post("disputes/:id/rewrite")
  @HttpCode(204)
  rewrite(
    @CurrentUser() user: User,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    const { note, ...email } = check(Rewrite, body);
    return this.disputes.rewrite(user.id, id, note, email);
  }

  @Post("disputes/:id/restore")
  @HttpCode(204)
  restore(
    @CurrentUser() user: User,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.disputes.restore(user.id, id, check(Restore, body).draftId);
  }

  @Post("disputes/:id/charges")
  @HttpCode(204)
  charges(
    @CurrentUser() user: User,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    const { findingIds, excluded } = check(Findings, body);
    return this.disputes.leaveOut(user.id, id, findingIds, excluded);
  }

  @Post("disputes/:id/keep")
  @HttpCode(204)
  keep(@CurrentUser() user: User, @Param("id") id: string) {
    return this.disputes.keepAll(user.id, id);
  }

  @Post("disputes/:id/sent")
  @HttpCode(204)
  sent(
    @CurrentUser() user: User,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.disputes.sent(user.id, id, check(Email, body));
  }

  @Post("disputes/:id/reply")
  @HttpCode(204)
  reply(
    @CurrentUser() user: User,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.disputes.reply(user.id, id, check(Reply, body).body);
  }

  @Post("disputes/:id/follow-up")
  @HttpCode(204)
  followUp(@CurrentUser() user: User, @Param("id") id: string) {
    return this.disputes.followUp(user.id, id);
  }

  @Post("disputes/:id/accept")
  @HttpCode(204)
  accept(
    @CurrentUser() user: User,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.disputes.accept(user.id, id, check(Amount, body).amount);
  }

  @Post("disputes/:id/close")
  @HttpCode(204)
  close(
    @CurrentUser() user: User,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.disputes.close(user.id, id, check(Amount, body).amount);
  }
}
