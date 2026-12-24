import {
  BadRequestException,
  createParamDecorator,
  type ExecutionContext,
} from "@nestjs/common";
import type { Request } from "express";
import type { z } from "zod";
import type { User } from "./generated/prisma/client";

export type Authed = Request & { user: User };
export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext) =>
    ctx.switchToHttp().getRequest<Authed>().user,
);

/** Checks a request body and answers with the first problem in plain words. */
export function check<S extends z.ZodType>(
  schema: S,
  body: unknown,
): z.infer<S> {
  const result = schema.safeParse(body);
  if (!result.success)
    throw new BadRequestException(result.error.issues[0]!.message);
  return result.data;
}

export type Upload = Express.Multer.File;
/** Browsers send file names as UTF-8, but the parser reads them as Latin-1. */
export const fileName = (file: Upload) =>
  Buffer.from(file.originalname, "latin1").toString("utf8").slice(0, 200);
