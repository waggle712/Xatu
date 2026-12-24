import { Controller, Get, HttpCode, HttpStatus, Param, Put, Req, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { readFile } from 'node:fs/promises';
import { AppError } from '../../common/errors.js';
import { localPath, LocalStorage, verifyReadToken, verifyUploadToken } from './local-storage.js';
import { isPublicReelKey } from './storage.js';

/**
 * Development and tests only (MEDIA_STORAGE=local): stands in for R2 signed uploads and the CDN.
 * Enforces the same rules as the signed R2 URL: expiry, exact content type and exact size.
 */
@ApiExcludeController()
@Controller('media/local')
export class LocalMediaController {
  private readonly storage = new LocalStorage();

  @Put('upload/:token')
  @HttpCode(200)
  async upload(@Param('token') token: string, @Req() req: Request): Promise<{ ok: true }> {
    const claims = verifyUploadToken(token);
    if (!claims)
      throw new AppError(
        'upload_url_invalid',
        'Upload link expired or invalid.',
        HttpStatus.FORBIDDEN,
      );
    const body = req.body as unknown;
    if (!Buffer.isBuffer(body))
      throw new AppError('upload_empty', 'No file received.', HttpStatus.BAD_REQUEST);
    if (req.headers['content-type'] !== claims.contentType || body.length !== claims.byteSize) {
      throw new AppError(
        'upload_mismatch',
        'File does not match the upload request.',
        HttpStatus.FORBIDDEN,
      );
    }
    await this.storage.write(claims.key, body);
    return { ok: true };
  }

  /**
   * Like the CDN: only public variants and reel videos. Uploads and private evidence are never
   * served here. Videos honour Range requests, as players need them to seek.
   */
  @Get('file/*path')
  async file(@Param('path') path: string | string[], @Res() res: Response): Promise<void> {
    const key = Array.isArray(path) ? path.join('/') : path;
    // Like R2 (cacheControlFor): reel files 5 minutes (Ruling 28); other files an hour locally.
    const original = key.startsWith('variants/') ? key.split('/').slice(2).join('/') : key;
    const cache = isPublicReelKey(original) ? 'public, max-age=300' : 'public, max-age=3600';
    if (PUBLIC_VIDEO_KEY.test(key)) {
      res.sendFile(
        localPath(key),
        { headers: { 'Cache-Control': cache }, cacheControl: false },
        (err) => {
          if (err && !res.headersSent)
            res.status(404).json({ error: { code: 'not_found', message: 'File not found.' } });
        },
      );
      return;
    }
    if (!key.startsWith('variants/')) {
      res.status(404).json({ error: { code: 'not_found', message: 'File not found.' } });
      return;
    }
    try {
      const data = await readFile(localPath(key));
      res.setHeader('Content-Type', typeOf(key));
      res.setHeader('Cache-Control', cache);
      res.send(data);
    } catch {
      res.status(404).json({ error: { code: 'not_found', message: 'File not found.' } });
    }
  }

  /** Stands in for a presigned R2 GET of a private object (dispute evidence). */
  @Get('private/:token')
  async private(@Param('token') token: string, @Res() res: Response): Promise<void> {
    const claims = verifyReadToken(token);
    const data = claims ? await this.storage.read(claims.read) : null;
    if (!claims || !data) {
      res.status(404).json({ error: { code: 'not_found', message: 'File not found.' } });
      return;
    }
    res.setHeader('Content-Type', typeOf(claims.read));
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(data);
  }
}

/** A published reel video (media/reels/<id>-<suffix>.mp4), or one from before Ruling 28. */
const PUBLIC_VIDEO_KEY = /^media\/(?:[0-9a-f-]{36}|reels\/[0-9a-f-]{36}-[A-Za-z0-9_-]{1,32})\.mp4$/;

function typeOf(key: string): string {
  if (key.endsWith('.m4a')) return 'audio/mp4';
  if (key.endsWith('.mp4')) return 'video/mp4';
  if (key.endsWith('.pdf')) return 'application/pdf';
  return key.endsWith('.png') ? 'image/png' : 'image/jpeg';
}
