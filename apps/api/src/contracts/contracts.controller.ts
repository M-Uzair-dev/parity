import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Put,
  Res,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { Response } from "express";
import { z } from "zod";
import type { User } from "../generated/prisma/client";
import { check, CurrentUser, type Upload } from "../http";
import { ContractsService, RuleInput } from "./contracts.service";

const limits = { fileSize: 10 * 1024 * 1024, files: 1 };
const Create = z.object({
  vendor: z
    .string({ error: "Enter the warehouse name" })
    .trim()
    .min(1, "Enter the warehouse name")
    .max(80),
});
const Answer = z.object({ option: z.number().int().min(0).nullable() });

@Controller("contracts")
export class ContractsController {
  constructor(@Inject(ContractsService) private contracts: ContractsService) {}

  @Get() list(@CurrentUser() u: User) {
    return this.contracts.list(u.id);
  }
  @Get(":id") get(@CurrentUser() u: User, @Param("id") id: string) {
    return this.contracts.get(u.id, id);
  }

  @Post()
  @UseInterceptors(FileInterceptor("file", { limits }))
  create(
    @CurrentUser() u: User,
    @Body() body: unknown,
    @UploadedFile() file?: Upload,
  ) {
    return this.contracts.create(u.id, check(Create, body).vendor, file);
  }

  @Post(":id/amendments")
  @UseInterceptors(FileInterceptor("file", { limits }))
  amend(
    @CurrentUser() u: User,
    @Param("id") id: string,
    @UploadedFile() file?: Upload,
  ) {
    return this.contracts.amend(u.id, id, file);
  }

  @Get(":id/files/:fileId")
  async file(
    @CurrentUser() u: User,
    @Param("id") id: string,
    @Param("fileId") fileId: string,
    @Res() res: Response,
  ) {
    const file = await this.contracts.file(u.id, id, fileId);
    res
      .set({
        "content-type": "application/pdf",
        "x-content-type-options": "nosniff",
        "content-disposition": `inline; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      })
      .send(Buffer.from(file.data));
  }

  @Post(":id/retry") @HttpCode(204) retry(
    @CurrentUser() u: User,
    @Param("id") id: string,
  ) {
    return this.contracts.retry(u.id, id);
  }
  @Post(":id/confirm") @HttpCode(204) confirm(
    @CurrentUser() u: User,
    @Param("id") id: string,
  ) {
    return this.contracts.confirm(u.id, id);
  }
  @Delete(":id") @HttpCode(204) remove(
    @CurrentUser() u: User,
    @Param("id") id: string,
  ) {
    return this.contracts.remove(u.id, id);
  }

  @Post(":id/rules") @HttpCode(204) add(
    @CurrentUser() u: User,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.contracts.add(u.id, id, check(RuleInput, body));
  }
  @Put(":id/rules/:rule") @HttpCode(204) edit(
    @CurrentUser() u: User,
    @Param("id") id: string,
    @Param("rule") rule: string,
    @Body() body: unknown,
  ) {
    return this.contracts.edit(u.id, id, rule, check(RuleInput, body));
  }
  @Delete(":id/rules/:rule") @HttpCode(204) removeRule(
    @CurrentUser() u: User,
    @Param("id") id: string,
    @Param("rule") rule: string,
  ) {
    return this.contracts.removeRule(u.id, id, rule);
  }
  @Post(":id/rules/:rule/answer") @HttpCode(204) answer(
    @CurrentUser() u: User,
    @Param("id") id: string,
    @Param("rule") rule: string,
    @Body() body: unknown,
  ) {
    return this.contracts.answer(u.id, id, rule, check(Answer, body).option);
  }
}
