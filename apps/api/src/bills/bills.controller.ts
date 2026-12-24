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
import { isDate } from "../dates";
import type { User } from "../generated/prisma/client";
import { check, CurrentUser, type Upload } from "../http";
import { BillViewsService, FILTERS } from "./bill-views.service";
import { BillsService } from "./bills.service";

const MAX_FILE_SIZE = 10 * 1024 * 1024;

/** Column choices arrive as JSON text, because the request also carries files. */
const columns = z
  .string()
  .default("{}")
  .transform((text, ctx) => {
    try {
      return JSON.parse(text) as unknown;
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

const EXCEL =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

function download(res: Response, name: string, body: Buffer | string) {
  const isExcel = /\.xlsx$/i.test(name);
  res.set({
    "content-type": isExcel ? EXCEL : "text/csv; charset=utf-8",
    "x-content-type-options": "nosniff",
    "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
  });
  res.send(body);
}

@Controller("bills")
export class BillsController {
  constructor(
    @Inject(BillsService) private bills: BillsService,
    @Inject(BillViewsService) private views: BillViewsService,
  ) {}

  @Get()
  list(@CurrentUser() user: User) {
    return this.views.list(user.id);
  }

  @Get(":id")
  get(@CurrentUser() user: User, @Param("id") id: string) {
    return this.views.get(user.id, id);
  }

  @Get(":id/lines")
  lines(
    @CurrentUser() user: User,
    @Param("id") id: string,
    @Query() query: unknown,
  ) {
    const { filter, page, search } = check(Lines, query);
    return this.views.lines(user.id, id, filter, page, search);
  }

  @Get(":id/evidence.csv")
  async evidence(
    @CurrentUser() user: User,
    @Param("id") id: string,
    @Res() res: Response,
  ) {
    const { name, text } = await this.views.evidence(user.id, id);
    download(res, name, text);
  }

  @Get(":id/original")
  async original(
    @CurrentUser() user: User,
    @Param("id") id: string,
    @Res() res: Response,
  ) {
    const { data, fileName } = await this.views.original(user.id, id);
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
      { limits: { fileSize: MAX_FILE_SIZE } },
    ),
  )
  create(
    @CurrentUser() user: User,
    @Body() body: unknown,
    @UploadedFiles()
    files: { bill?: Upload[]; orders?: Upload[]; original?: Upload[] },
  ) {
    return this.bills.create(user.id, check(Create, body), {
      bill: files?.bill?.[0],
      orders: files?.orders?.[0],
      original: files?.original?.[0],
    });
  }

  @Post(":id/labels")
  @HttpCode(204)
  labels(
    @CurrentUser() user: User,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.bills.confirmLabels(user.id, id, check(Labels, body).labels);
  }

  @Post(":id/recheck")
  @HttpCode(204)
  recheck(@CurrentUser() user: User, @Param("id") id: string) {
    return this.bills.recheck(user.id, id);
  }

  @Post(":id/rematch")
  @HttpCode(204)
  rematch(@CurrentUser() user: User, @Param("id") id: string) {
    return this.bills.rematch(user.id, id);
  }

  @Post(":id/exclude")
  @HttpCode(204)
  exclude(
    @CurrentUser() user: User,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    const { findingIds, excluded } = check(Exclude, body);
    return this.bills.exclude(user.id, id, findingIds, excluded);
  }

  @Delete(":id")
  @HttpCode(204)
  remove(@CurrentUser() user: User, @Param("id") id: string) {
    return this.bills.remove(user.id, id);
  }
}
