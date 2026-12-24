import { Controller, Get, HttpCode } from "@nestjs/common";
import { Public } from "./auth/guard";

/** Shows that the server is up. It never touches the database. */
@Controller("health")
export class HealthController {
  @Public()
  @Get()
  @HttpCode(204)
  check() {
    /* answering is enough */
  }
}
