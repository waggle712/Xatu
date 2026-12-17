/**
 * Object storage for media. Cloudflare R2 in staging/production, a local folder in
 * development and tests. The rest of the app only sees this interface.
 */
export interface MediaStorage {
  /** A short-lived URL the phone PUTs the file to. The signature pins the type and exact size. */
  createUploadUrl(input: {
    key: string;
    contentType: string;
    byteSize: number;
    expiresInSeconds: number;
  }): Promise<{ url: string; headers: Record<string, string> }>;
  /** Returns null if the object does not exist. */
  read(key: string): Promise<Buffer | null>;
  write(key: string, body: Buffer, contentType: string): Promise<void>;
  delete(key: string): Promise<void>;
  /**
   * Copies one object to another key inside the bucket (no download), with the cache headers of
   * the destination's prefix. False when the source does not exist.
   */
  copy(from: string, to: string, contentType: string): Promise<boolean>;
  exists(key: string): Promise<boolean>;
  /** A short-lived URL to read one private object (dispute evidence), after an access check. */
  createReadUrl(key: string, expiresInSeconds: number): Promise<string>;
}

/** Builds variant URLs from a storage key at read time and prepares variants when an image is ready. */
export interface ImageVariants {
  urls(storageKey: string): { thumb: string; card: string; full: string };
  /** The public URL of a stored file as it is, not resized (a reel video). Never a private key. */
  publicUrl(storageKey: string): string;
  /** Makes sure each variant can be served (Cloudflare: warms the transform; local: generates files). */
  register(storageKey: string, original: Buffer): Promise<void>;
  /** Removes generated sizes (local files); on Cloudflare they expire from the edge cache. */
  remove(storageKey: string): Promise<void>;
}

export const MEDIA_STORAGE = Symbol('MEDIA_STORAGE');
export const IMAGE_VARIANTS = Symbol('IMAGE_VARIANTS');

/**
 * A published reel file: media/reels/<assetId>-<suffix>.<ext>. Each publication (post, restore)
 * gets a fresh suffix, so a URL cached before a takedown never serves the file again.
 */
export function isPublicReelKey(key: string): boolean {
  return key.startsWith('media/reels/');
}

/**
 * Cache-Control for a stored object, by its key (Ruling 28). Reel files: 5 minutes, so a
 * takedown takes effect without a CDN purge. Other public media: a year, immutable (their keys
 * never change content). Private files: never cached.
 */
export function cacheControlFor(key: string): string {
  if (key.startsWith('private/')) return 'private, no-store';
  if (isPublicReelKey(key)) return 'public, max-age=300';
  return 'public, max-age=31536000, immutable';
}
