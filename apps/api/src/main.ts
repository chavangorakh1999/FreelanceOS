import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { configureApp } from './app.factory';
import { loadEnv } from './config/env';

async function bootstrap() {
  const env = loadEnv();
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.set('trust proxy', env.trustProxy); // proxies in front: the platform's load balancer, plus the web app's /api proxy if used
  configureApp(app, env.webOrigin);
  app.enableShutdownHooks();
  await app.listen(env.port);
}
bootstrap();
