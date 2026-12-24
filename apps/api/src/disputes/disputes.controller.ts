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

const Text = z.object({
  subject: z.string().trim().min(1, "Add a subject").max(300),
  body: z.string().trim().min(1, "The email is empty").max(20_000),
});
const Rewrite = Text.extend({
  note: z.string().trim().min(1, "Say what should change").max(1000),
});
const Amount = z.object({ amount: z.string().max(30) });
const Findings = z.object({
  findingIds: z.array(z.string()).min(1).max(20_000),
  excluded: z.boolean(),
});

@Controller()
export class DisputesController {
  constructor(@Inject(DisputesService) private disputes: DisputesService) {}

  @Post("bills/:id/dispute") create(
    @CurrentUser() u: User,
    @Param("id") id: string,
  ) {
    return this.disputes.create(u.id, id);
  }
  @Get("disputes") list(@CurrentUser() u: User) {
    return this.disputes.list(u.id);
  }
  @Get("disputes/:id") get(@CurrentUser() u: User, @Param("id") id: string) {
    return this.disputes.get(u.id, id);
  }
  @Put("disputes/:id/draft") @HttpCode(204) save(
    @CurrentUser() u: User,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.disputes.saveDraft(u.id, id, check(Text, body));
  }
  @Post("disputes/:id/rewrite") @HttpCode(204) rewrite(
    @CurrentUser() u: User,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    const { note, ...text } = check(Rewrite, body);
    return this.disputes.rewrite(u.id, id, note, text);
  }
  @Post("disputes/:id/restore") @HttpCode(204) restore(
    @CurrentUser() u: User,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.disputes.restore(
      u.id,
      id,
      check(z.object({ draftId: z.string() }), body).draftId,
    );
  }
  @Post("disputes/:id/charges") @HttpCode(204) charges(
    @CurrentUser() u: User,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    const { findingIds, excluded } = check(Findings, body);
    return this.disputes.leaveOut(u.id, id, findingIds, excluded);
  }
  @Post("disputes/:id/keep") @HttpCode(204) keep(
    @CurrentUser() u: User,
    @Param("id") id: string,
  ) {
    return this.disputes.keepAll(u.id, id);
  }
  @Post("disputes/:id/sent") @HttpCode(204) sent(
    @CurrentUser() u: User,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.disputes.sent(u.id, id, check(Text, body));
  }
  @Post("disputes/:id/reply") @HttpCode(204) reply(
    @CurrentUser() u: User,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.disputes.reply(
      u.id,
      id,
      check(
        z.object({
          body: z.string().trim().min(2, "Paste the reply first").max(20_000),
        }),
        body,
      ).body,
    );
  }
  @Post("disputes/:id/follow-up") @HttpCode(204) followUp(
    @CurrentUser() u: User,
    @Param("id") id: string,
  ) {
    return this.disputes.followUp(u.id, id);
  }
  @Post("disputes/:id/accept") @HttpCode(204) accept(
    @CurrentUser() u: User,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.disputes.accept(u.id, id, check(Amount, body).amount);
  }
  @Post("disputes/:id/close") @HttpCode(204) close(
    @CurrentUser() u: User,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.disputes.close(u.id, id, check(Amount, body).amount);
  }
}
