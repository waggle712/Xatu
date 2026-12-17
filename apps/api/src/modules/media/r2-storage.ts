import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  NoSuchKey,
  NotFound,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { IMAGE_VARIANTS as SIZES } from '@xatu/shared';
import { env } from '../../config/env.js';
import type { ImageVariants, MediaStorage } from './storage.js';

/** Cloudflare R2 through its S3-compatible API. The bucket stays private. */
export class R2Storage implements MediaStorage {
  private readonly s3 = new S3Client({
    region: 'auto',
    endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY },
  });

  async createUploadUrl(input: {
    key: string;
    contentType: string;
    byteSize: number;
    expiresInSeconds: number;
  }) {
    const command = new PutObjectCommand({
      Bucket: env.R2_BUCKET,
      Key: input.key,
      ContentType: input.contentType,
      ContentLength: input.byteSize,
    });
    const url = await getSignedUrl(this.s3, command, {
      expiresIn: input.expiresInSeconds,
      signableHeaders: new Set(['content-type', 'content-length']),
    });
    return { url, headers: { 'Content-Type': input.contentType } };
  }

  async createReadUrl(key: string, expiresInSeconds: number): Promise<string> {
    return getSignedUrl(this.s3, new GetObjectCommand({ Bucket: env.R2_BUCKET, Key: key }), {
      expiresIn: expiresInSeconds,
    });
  }

  async read(key: string): Promise<Buffer | null> {
    try {
      const res = await this.s3.send(new GetObjectCommand({ Bucket: env.R2_BUCKET, Key: key }));
      if (!res.Body) return null;
      // Wrap the bytes instead of copying them (reel videos are up to REELS_MAX_BYTES).
      const bytes = await res.Body.transformToByteArray();
      return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    } catch (err) {
      if (err instanceof NoSuchKey) return null;
      throw err;
    }
  }

  async write(key: string, body: Buffer, contentType: string): Promise<void> {
    await this.s3.send(
      new PutObjectCommand({
        Bucket: env.R2_BUCKET,
        Key: key,
        Body: body,
        ContentType: contentType,
        CacheControl: cacheControl(key),
      }),
    );
  }

  async delete(key: string): Promise<void> {
    await this.s3.send(new DeleteObjectCommand({ Bucket: env.R2_BUCKET, Key: key }));
  }

  /** Server-side copy (a reel video never passes through the API); headers follow the new key. */
  async copy(from: string, to: string, contentType: string): Promise<boolean> {
    try {
      await this.s3.send(
        new CopyObjectCommand({
          Bucket: env.R2_BUCKET,
          Key: to,
          CopySource: `${env.R2_BUCKET}/${encodeURIComponent(from).replace(/%2F/g, '/')}`,
          MetadataDirective: 'REPLACE',
          ContentType: contentType,
          CacheControl: cacheControl(to),
        }),
      );
      return true;
    } catch (err) {
      if (err instanceof NoSuchKey || (err as { name?: string }).name === 'NoSuchKey') return false;
      throw err;
    }
  }

  async exists(key: string): Promise<boolean> {
    try {
      await this.s3.send(new HeadObjectCommand({ Bucket: env.R2_BUCKET, Key: key }));
      return true;
    } catch (err) {
      if (err instanceof NotFound || (err as { name?: string }).name === 'NotFound') return false;
      throw err;
    }
  }
}

/**
 * Public objects are cached for a year at the edge. A reel taken down later is moved to a private
 * key, but the edge may still serve the old public copy until it is purged (TODO: CDN purge).
 */
function cacheControl(key: string): string {
  return key.startsWith('private/') ? 'private, no-store' : 'public, max-age=31536000, immutable';
}

/**
 * Cloudflare Image Transformations on the zone in front of the bucket: thumb, card and full
 * are URL variants of one stored image (each size is billed once a month, however often viewed).
 */
export class CloudflareImageVariants implements ImageVariants {
  private readonly base = env.MEDIA_PUBLIC_BASE_URL.replace(/\/$/, '');

  urls(storageKey: string) {
    const url = (width: number) =>
      `${this.base}/cdn-cgi/image/width=${width},fit=scale-down,quality=80,format=auto/${storageKey}`;
    return { thumb: url(SIZES.thumb), card: url(SIZES.card), full: url(SIZES.full) };
  }

  /** Served straight from the bucket through the zone; Cloudflare caches it and honours Range. */
  publicUrl(storageKey: string): string {
    return `${this.base}/${storageKey}`;
  }

  /** Requests each variant once so Cloudflare creates and caches it; a failure is retried by the job. */
  async register(storageKey: string): Promise<void> {
    for (const url of Object.values(this.urls(storageKey))) {
      const res = await fetch(url, { method: 'GET', signal: AbortSignal.timeout(15_000) });
      if (!res.ok) throw new Error(`Variant ${url} returned ${res.status}`);
      await res.arrayBuffer();
    }
  }

  /** Nothing stored: Cloudflare makes sizes from the original on request and caches them. */
  async remove(): Promise<void> {}
}
