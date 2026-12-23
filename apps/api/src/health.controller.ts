import { Controller, Get, HttpCode } from '@nestjs/common';
import { Public } from './auth/guard';

/** The website asks this to learn whether the server is awake. It never touches the database. */
@Controller('health')
export class HealthController {
  @Public() @Get() @HttpCode(204) check() { /* answering is enough */ }
}
