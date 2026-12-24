import {
  Body,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  Inject,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import type { Response } from "express";
import { z } from "zod";
import { Db } from "../db";
import { env } from "../env";
import type { User } from "../generated/prisma/client";
import { check, CurrentUser, type Authed } from "../http";
import { COOKIE, Public } from "./guard";
import { hashPassword, passwordMatches } from "./password";

const email = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("Enter a valid email address"));
const SignUp = z.object({
  name: z.string().trim().min(1, "Enter your name").max(80),
  email,
  password: z
    .string()
    .min(8, "Use at least 8 characters for your password")
    .max(200),
});
const SignIn = z.object({
  email,
  password: z.string().min(1, "Enter your password").max(200),
});
export const SESSION_DAYS = 7;

@Controller("auth")
export class AuthController {
  constructor(
    @Inject(Db) private db: Db,
    @Inject(JwtService) private jwt: JwtService,
  ) {}

  /** A guest who signs up keeps everything they have added. */
  @Public()
  @Post("sign-up")
  async signUp(
    @Body() body: unknown,
    @Req() req: Partial<Authed>,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { password, ...details } = check(SignUp, body);
    const data = {
      ...details,
      passwordHash: await hashPassword(password),
      isGuest: false,
    };
    try {
      return await this.start(
        res,
        req.user?.isGuest
          ? await this.db.user.update({ where: { id: req.user.id }, data })
          : await this.db.user.create({ data }),
      );
    } catch (e) {
      if ((e as { code?: string }).code === "P2002")
        throw new ConflictException(
          "There is already an account with this email. Sign in instead.",
        );
      throw e;
    }
  }

  @Public()
  @HttpCode(200)
  @Post("sign-in")
  async signIn(
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { email, password } = check(SignIn, body);
    const user = await this.db.user.findUnique({ where: { email } });
    if (!(await passwordMatches(password, user?.passwordHash)) || !user)
      throw new UnauthorizedException("That email and password do not match");
    return this.start(res, user);
  }

  @Public()
  @Post("guest")
  async guest(@Res({ passthrough: true }) res: Response) {
    return this.start(
      res,
      await this.db.user.create({ data: { name: "Guest", isGuest: true } }),
    );
  }

  @Public()
  @HttpCode(204)
  @Post("sign-out")
  signOut(@Res({ passthrough: true }) res: Response) {
    res.clearCookie(COOKIE, { path: "/" });
  }

  @Get("me")
  me(@CurrentUser() user: User) {
    return shown(user);
  }

  private async start(res: Response, user: User) {
    const token = await this.jwt.signAsync({ sub: user.id });
    res.cookie(COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: env.NODE_ENV === "production",
      path: "/",
      maxAge: SESSION_DAYS * 86_400_000,
    });
    return shown(user);
  }
}

const shown = ({ id, name, email, isGuest }: User) => ({
  id,
  name,
  email,
  isGuest,
});
