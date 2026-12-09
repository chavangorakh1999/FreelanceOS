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
  if (env.devEmailLinks && env.nodeEnv === 'production') {
    // Loud on purpose: links that should go by email are shown on screen, so anyone can reset any password.
    console.warn('WARNING: DEV_EMAIL_LINKS=on. Password reset and invitation links are shown on screen. Use only on a private dev or staging server.');
  }
  await app.listen(env.port);
}
bootstrap();
