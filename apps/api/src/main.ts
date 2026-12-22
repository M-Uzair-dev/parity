import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module';
import { env } from './env';

const app = await NestFactory.create(AppModule);
app.setGlobalPrefix('api');
app.use(cookieParser());
app.enableShutdownHooks();
// Only the web app talks to this, through its own /api path.
await app.listen(env.API_PORT, '127.0.0.1');
