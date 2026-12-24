import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  Res,
  UploadedFiles,
  UseInterceptors,
} from "@nestjs/common";
import { FileFieldsInterceptor } from "@nestjs/platform-express";
import type { Response } from "express";
import { z } from "zod";
import { isDate } from "../contracts/rule-form";
import type { User } from "../generated/prisma/client";
import { check, CurrentUser, type Upload } from "../http";
import { BillsService, FILTERS } from "./bills.service";

const columns = z
  .string()
  .default("{}")
  .transform((s, ctx) => {
    try {
      return JSON.parse(s) as unknown;
    } catch {
      ctx.addIssue("The column choices could not be read");
      return z.NEVER;
    }
  })
  .pipe(z.record(z.string(), z.string().max(200)));
const Create = z.object({
  contractId: z
    .string({ error: "Choose the contract for this bill" })
    .min(1, "Choose the contract for this bill"),
  number: z
    .string({ error: "Enter the invoice number" })
    .trim()
    .min(1, "Enter the invoice number")
    .max(60),
  date: z
    .string({ error: "Enter the invoice date" })
    .refine(isDate, "Enter the invoice date"),
  columns,
  orderColumns: columns,
});
const Lines = z.object({
  filter: z.enum(FILTERS).default("all"),
  page: z.coerce.number().int().min(0).default(0),
  search: z.string().trim().max(100).default(""),
});
const Labels = z.object({
  labels: z.record(z.string(), z.string().nullable()),
});
const Exclude = z.object({
  findingIds: z.array(z.string()).min(1).max(20_000),
  excluded: z.boolean(),
});
const download = (res: Response, name: string, body: Buffer | string) =>
  res
    .set({
      "content-type": /\.xlsx$/i.test(name)
        ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        : "text/csv; charset=utf-8",
      "x-content-type-options": "nosniff",
      "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
    })
    .send(body);

@Controller("bills")
export class BillsController {
  constructor(@Inject(BillsService) private bills: BillsService) {}

  @Get() list(@CurrentUser() u: User) {
    return this.bills.list(u.id);
  }
  @Get(":id") get(@CurrentUser() u: User, @Param("id") id: string) {
    return this.bills.get(u.id, id);
  }
  @Get(":id/lines") lines(
    @CurrentUser() u: User,
    @Param("id") id: string,
    @Query() query: unknown,
  ) {
    const { filter, page, search } = check(Lines, query);
    return this.bills.lines(u.id, id, filter, page, search);
  }
  @Get(":id/evidence.csv") async evidence(
    @CurrentUser() u: User,
    @Param("id") id: string,
    @Res() res: Response,
  ) {
    const { name, text } = await this.bills.evidence(u.id, id);
    download(res, name, text);
  }
  @Get(":id/original") async original(
    @CurrentUser() u: User,
    @Param("id") id: string,
    @Res() res: Response,
  ) {
    const { data, fileName } = await this.bills.original(u.id, id);
    download(res, fileName, Buffer.from(data));
  }

  /** An Excel bill arrives as the CSV the website made from it, together with the original. */
  @Post()
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: "bill", maxCount: 1 },
        { name: "orders", maxCount: 1 },
        { name: "original", maxCount: 1 },
      ],
      { limits: { fileSize: 10 * 1024 * 1024 } },
    ),
  )
  create(
    @CurrentUser() u: User,
    @Body() body: unknown,
    @UploadedFiles()
    files: { bill?: Upload[]; orders?: Upload[]; original?: Upload[] },
  ) {
    return this.bills.create(
      u.id,
      check(Create, body),
      files?.bill?.[0],
      files?.orders?.[0],
      files?.original?.[0],
    );
  }

  @Post(":id/labels") @HttpCode(204) labels(
    @CurrentUser() u: User,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.bills.confirmLabels(u.id, id, check(Labels, body).labels);
  }
  @Post(":id/recheck") @HttpCode(204) recheck(
    @CurrentUser() u: User,
    @Param("id") id: string,
  ) {
    return this.bills.recheck(u.id, id);
  }
  @Post(":id/rematch") @HttpCode(204) rematch(
    @CurrentUser() u: User,
    @Param("id") id: string,
  ) {
    return this.bills.rematch(u.id, id);
  }
  @Post(":id/exclude") @HttpCode(204) exclude(
    @CurrentUser() u: User,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    const { findingIds, excluded } = check(Exclude, body);
    return this.bills.exclude(u.id, id, findingIds, excluded);
  }
  @Delete(":id") @HttpCode(204) remove(
    @CurrentUser() u: User,
    @Param("id") id: string,
  ) {
    return this.bills.remove(u.id, id);
  }
}
