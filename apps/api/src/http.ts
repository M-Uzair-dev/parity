import {
  BadRequestException,
  createParamDecorator,
  type ExecutionContext,
} from "@nestjs/common";
import type { Request } from "express";
import type { z } from "zod";
import type { User } from "./generated/prisma/client";

/** A request the guard has let through. */
export type Authed = Request & { user: User };

/** Gives a route the signed-in user: `get(@CurrentUser() user: User)`. */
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
  if (!result.success) {
    throw new BadRequestException(result.error.issues[0]!.message);
  }
  return result.data;
}

export type Upload = Express.Multer.File;

/** Browsers send file names as UTF-8, but the parser reads them as Latin-1. */
export function fileName(file: Upload): string {
  const bytes = Buffer.from(file.originalname, "latin1");
  return bytes.toString("utf8").slice(0, 200);
}

/** Whether a save failed because the same value already exists, such as a second account with one email. */
export const isDuplicate = (error: unknown) =>
  (error as { code?: string }).code === "P2002";
