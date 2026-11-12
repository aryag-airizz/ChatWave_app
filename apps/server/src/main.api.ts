import 'reflect-metadata';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { mkdirSync } from 'node:fs';
import { AppModule } from './app.module';
import { env } from './kernel/config/env';
import { ProblemFilter } from './kernel/http/problem.filter';
import { LocalDiskStorage, PUBLIC_MEDIA_PREFIX } from './kernel/storage/storage.service';
import { AUTH, type Auth } from './modules/identity/auth';

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
/** Requests per minute from one address. Sign-in is tighter; Meta's webhooks and media are exempt. */
const RATE_LIMIT = 1200;
const AUTH_RATE_LIMIT = 30;

/** Hands /api/auth/* to Better Auth, which speaks the Fetch API. */
function mountAuth(app: NestFastifyApplication) {
  const auth = app.get<Auth>(AUTH);
  app.getHttpAdapter().getInstance().route({
    method: ['GET', 'POST'],
    url: '/api/auth/*',
    handler: async (request, reply) => {
      const headers = new Headers();
      for (const [key, value] of Object.entries(request.headers)) {
        if (value) headers.set(key, Array.isArray(value) ? value.join(', ') : value);
      }
      const response = await auth.handler(
        new Request(new URL(request.url, env.APP_URL), {
          method: request.method,
          headers,
          body: request.body ? JSON.stringify(request.body) : undefined,
        }),
      );
      reply.status(response.status);
      response.headers.forEach((value, key) => {
        if (key !== 'set-cookie') reply.header(key, value);
      });
      const cookies = response.headers.getSetCookie();
      if (cookies.length > 0) reply.header('set-cookie', cookies);
      return reply.send(response.body ? await response.text() : null);
    },
  });
}

async function bootstrap() {
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, new FastifyAdapter({ trustProxy: true }), {
    rawBody: true, // webhook signatures are checked against the raw bytes
  });

  // Media is fetched by WhatsApp and shown in the web app from another origin.
  await app.register(helmet, { crossOriginResourcePolicy: { policy: 'cross-origin' }, contentSecurityPolicy: false });
  await app.register(rateLimit, {
    max: (request) => (request.url.startsWith('/api/auth/') && request.method === 'POST' ? AUTH_RATE_LIMIT : RATE_LIMIT),
    timeWindow: '1 minute',
    keyGenerator: (request) => `${request.ip}:${request.url.startsWith('/api/auth/') ? 'auth' : 'api'}`,
    allowList: (request) => request.url.startsWith('/webhooks/') || request.url.startsWith(PUBLIC_MEDIA_PREFIX) || request.url === '/health',
    errorResponseBuilder: (_request, context) => ({
      statusCode: 429,
      type: 'about:blank',
      status: 429,
      title: `Too many requests. Try again in ${Math.ceil(context.ttl / 1000)} seconds.`,
    }),
  });
  await app.register(multipart, { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } });
  mkdirSync(LocalDiskStorage.publicRoot(), { recursive: true });
  await app.register(fastifyStatic, {
    root: LocalDiskStorage.publicRoot(),
    prefix: PUBLIC_MEDIA_PREFIX,
    decorateReply: false,
    maxAge: '30d',
    immutable: true,
  });

  app.useGlobalFilters(new ProblemFilter());
  app.enableShutdownHooks();
  mountAuth(app);

  await app.listen(env.PORT, '0.0.0.0');
  new Logger('API').log(`Listening on ${env.API_PUBLIC_URL} (Meta mode: ${env.META_MODE})`);
}

void bootstrap();
