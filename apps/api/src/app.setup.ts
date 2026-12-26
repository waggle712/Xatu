import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { type Express, json, type NextFunction, raw, type Request, type Response } from 'express';
import { APP_NAME } from '@xatu/config/brand';
import { MAX_IMAGE_BYTES } from '@xatu/shared';
import { ApiExceptionFilter } from './common/api-exception.filter.js';
import { env } from './config/env.js';

/** Shared by main.ts and the e2e tests so both run the same app. */
export function configureApp(app: INestApplication): void {
  const http = app.getHttpAdapter().getInstance() as Express;
  http.disable('x-powered-by');
  // Plain safety headers on every answer; the shared-link and legal pages are opened in browsers.
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (env.NODE_ENV === 'production') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000');
    }
    next();
  });
  app.useGlobalFilters(new ApiExceptionFilter());
  if (env.MEDIA_STORAGE === 'local') {
    // Local stand-in for R2 uploads: the raw body, at most a reel video (or 10 MB for photos).
    const limit = Math.max(MAX_IMAGE_BYTES, env.REELS_MAX_BYTES);
    app.use('/media/local/upload', raw({ type: () => true, limit }));
  }
  // Staff files (5 MB, base64); every other JSON body keeps the small default limit.
  // Wrapped, because Nest leaves out its own JSON reader when it finds one by its usual name.
  const staffFiles = json({ limit: '7mb' });
  for (const path of ['/admin/people/files', '/admin/collections/photo']) {
    app.use(path, (req: Request, res: Response, next: NextFunction) => staffFiles(req, res, next));
  }
  app.enableShutdownHooks();

  // The route list helps an attacker more than a customer: laptops and tests only.
  if (env.NODE_ENV === 'production') return;
  const config = new DocumentBuilder()
    .setTitle(`${APP_NAME} API`)
    .setVersion('0.1.0')
    .addBearerAuth()
    .build();
  SwaggerModule.setup('docs', app, () => SwaggerModule.createDocument(app, config), {
    jsonDocumentUrl: 'docs/openapi.json',
  });
}
