import { Controller, Get, NotFoundException, Param, Res, UseGuards } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Response } from 'express';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit.js';

const load = (name: string) => readFileSync(join(import.meta.dirname, 'site-assets', name));

/** The only files the web pages use. Named one by one: no path from a request reaches the disk. */
const FILES = new Map([
  ['stork.webp', { type: 'image/webp', data: load('stork.webp') }],
  ['figtree.woff2', { type: 'font/woff2', data: load('figtree.woff2') }],
]);

@ApiExcludeController()
@Controller('site')
@UseGuards(RateLimitGuard)
export class SiteAssetsController {
  @Get(':file')
  @RateLimit({ name: 'web:assets', limit: 600, windowSeconds: 60 })
  file(@Param('file') name: string, @Res() res: Response): void {
    const file = FILES.get(name);
    if (!file) throw new NotFoundException();
    res
      .type(file.type)
      .set({ 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff' })
      .send(file.data);
  }
}
