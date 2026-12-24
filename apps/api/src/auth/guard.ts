import {
  Inject,
  Injectable,
  SetMetadata,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { Db } from "../db";
import type { Authed } from "../http";

export const COOKIE = "parity_token";
/** Marks a route that works without signing in. */
export const Public = () => SetMetadata("public", true);

/** Every route needs a signed-in user unless it is marked @Public. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    @Inject(Db) private db: Db,
    @Inject(JwtService) private jwt: JwtService,
    @Inject(Reflector) private reflector: Reflector,
  ) {}

  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<Authed>();
    const user = await this.userFrom(req.cookies?.[COOKIE]);
    if (user) req.user = user;

    const isPublic = this.reflector.getAllAndOverride("public", [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (!user && !isPublic) throw new UnauthorizedException("Please sign in");
    return true;
  }

  private async userFrom(token: string | undefined) {
    if (!token) return null;
    try {
      const { sub } = await this.jwt.verifyAsync<{ sub: string }>(token);
      return await this.db.user.findUnique({ where: { id: sub } });
    } catch (e) {
      // An old or changed token means "not signed in". Anything else is a real error.
      if (e instanceof Error && /Token|jwt|NotBefore/.test(e.name)) return null;
      throw e;
    }
  }
}
