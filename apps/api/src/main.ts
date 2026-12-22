import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module';
import { env } from './env';

const app = await NestFactory.create(AppModule);
app.setGlobalPrefix('api');
app.use(cookieParser());
app.enableShutdownHooks();
// Only the web app talks to this, through its own /api path. At home it is closed to other machines.
if (env.PORT) await app.listen(env.PORT, '0.0.0.0');
else await app.listen(env.API_PORT, '127.0.0.1');
