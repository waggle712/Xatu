import {
  AUDIO_PURPOSES,
  isAudioPurpose,
  isPrivateMediaPurpose,
  isReelMediaPurpose,
  isVideoPurpose,
} from '@xatu/shared';
import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { type Job, Queue, UnrecoverableError, Worker } from 'bullmq';
import type { Redis } from 'ioredis';
import { env } from '../../config/env.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { bullConnection, FINISHED_JOBS, QUEUES } from '../../queue/queue.js';
import { processAudio } from './audio-processor.js';
import { processImage } from './image-processor.js';
import { processVideo } from './video-processor.js';
import type { MediaJob } from './media.service.js';
import { IMAGE_VARIANTS, type ImageVariants, MEDIA_STORAGE, type MediaStorage } from './storage.js';

/**
 * Processes uploads: verify → strip EXIF/GPS → blurhash → store clean copy → register variants.
 * Temporary failures are retried with exponential backoff (5 attempts); after the last one the
 * job goes to the dead-letter queue, the asset is rejected and an alert is raised.
 */
@Injectable()
export class MediaWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MediaWorker.name);
  private worker?: Worker<MediaJob>;
  private deadLetter?: Queue;
  private connection?: Redis;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(MEDIA_STORAGE) private readonly storage: MediaStorage,
    @Inject(IMAGE_VARIANTS) private readonly variants: ImageVariants,
  ) {}

  onModuleInit(): void {
    if (!env.RUN_WORKERS) return;
    this.connection = bullConnection();
    this.deadLetter = new Queue(QUEUES.mediaDeadLetter, {
      connection: this.connection,
      defaultJobOptions: FINISHED_JOBS,
    });
    this.worker = new Worker<MediaJob>(QUEUES.media, (job) => this.process(job), {
      connection: bullConnection(),
      concurrency: 4,
    });
    this.worker.on('failed', (job, err) => void this.onFailed(job, err));
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.deadLetter?.close();
    await this.connection?.quit().catch(() => undefined);
  }

  /** Exposed for tests. */
  async process(job: Pick<Job<MediaJob>, 'data'>): Promise<void> {
    const asset = await this.prisma.mediaAsset.findUnique({ where: { id: job.data.mediaId } });
    if (!asset || asset.status === 'ready' || asset.status === 'rejected') return; // duplicate or late job: nothing to do

    await this.prisma.mediaAsset.update({
      where: { id: asset.id },
      data: { status: 'processing', attempts: { increment: 1 } },
    });

    const upload = await this.storage.read(asset.uploadKey);
    if (!upload) {
      // The phone said it finished but the object is not there (yet). Retry, then dead-letter.
      throw new Error(`Upload ${asset.uploadKey} not found`);
    }

    if (isVideoPurpose(asset.purpose)) {
      await this.finishVideo(asset, upload);
      return;
    }

    if (isAudioPurpose(asset.purpose)) {
      await this.finishAudio(asset, upload, AUDIO_PURPOSES[asset.purpose]);
      return;
    }

    const result = await processImage(upload, asset.declaredType);
    if (!result.ok) {
      await this.reject(asset.id, asset.uploadKey, result.reason);
      throw new UnrecoverableError(`Rejected: ${result.reason}`);
    }

    const ext = result.contentType === 'image/png' ? 'png' : 'jpg';
    // Private photos (dispute evidence) get their own prefix and no public CDN variants. A reel
    // cover stays private too until a reel is posted with it (MediaService.setReelFilesPublic).
    const isPrivate = isPrivateMediaPurpose(asset.purpose) || isReelMediaPurpose(asset.purpose);
    const storageKey = `${isPrivate ? 'private' : 'media'}/${asset.id}.${ext}`;
    await this.storage.write(storageKey, result.body, result.contentType);
    if (!isPrivate) await this.variants.register(storageKey, result.body);

    await this.prisma.$transaction(async (tx) => {
      await tx.mediaAsset.update({
        where: { id: asset.id },
        data: {
          status: 'ready',
          storageKey,
          contentType: result.contentType,
          byteSize: result.body.length,
          width: result.width,
          height: result.height,
          blurhash: result.blurhash,
          readyAt: new Date(),
        },
      });
      await tx.outboxEvent.create({
        data: {
          topic: 'media.ready',
          aggregateId: asset.id,
          payload: { mediaId: asset.id, purpose: asset.purpose },
        },
      });
    });
    await this.storage.delete(asset.uploadKey).catch(() => undefined);
  }

  /** Voice notes: checked (real .m4a, length within the limit), stored privately, not transcoded. */
  private async finishAudio(
    asset: { id: string; uploadKey: string; purpose: string },
    upload: Buffer,
    maxSeconds: number,
  ): Promise<void> {
    const result = processAudio(upload, maxSeconds);
    if (!result.ok) {
      await this.reject(asset.id, asset.uploadKey, result.reason);
      throw new UnrecoverableError(`Rejected: ${result.reason}`);
    }
    const storageKey = `private/${asset.id}.m4a`;
    await this.storage.write(storageKey, result.body, result.contentType);
    await this.markReady(asset, {
      storageKey,
      contentType: result.contentType,
      byteSize: result.body.length,
      durationMs: result.durationMs,
    });
  }

  /**
   * Reel videos: checked (real MP4 with a video track, length and size within the reel limits),
   * location and other metadata wiped, stored privately until a reel is posted with it (then
   * MediaService.setReelFilesPublic moves it). Not transcoded, no image variants.
   */
  private async finishVideo(
    asset: { id: string; uploadKey: string; purpose: string },
    upload: Buffer,
  ): Promise<void> {
    // processVideo wipes metadata in place; upload is not used again after this.
    const result = processVideo(upload, {
      minMs: env.REELS_MIN_SECONDS * 1000,
      maxMs: (env.REELS_MAX_SECONDS + 1) * 1000, // a second of slack for the phone's trimming
      maxBytes: env.REELS_MAX_BYTES,
    });
    if (!result.ok) {
      await this.reject(asset.id, asset.uploadKey, result.reason);
      throw new UnrecoverableError(`Rejected: ${result.reason}`);
    }
    const storageKey = `private/${asset.id}.mp4`;
    await this.storage.write(storageKey, result.body, result.contentType);
    await this.markReady(asset, {
      storageKey,
      contentType: result.contentType,
      byteSize: result.body.length,
      durationMs: result.durationMs,
      width: result.width,
      height: result.height,
    });
  }

  /** Marks the asset ready with its facts, announces it, and drops the original upload. */
  private async markReady(
    asset: { id: string; uploadKey: string; purpose: string },
    facts: {
      storageKey: string;
      contentType: string;
      byteSize: number;
      durationMs?: number;
      width?: number;
      height?: number;
    },
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.mediaAsset.update({
        where: { id: asset.id },
        data: { status: 'ready', ...facts, readyAt: new Date() },
      });
      await tx.outboxEvent.create({
        data: {
          topic: 'media.ready',
          aggregateId: asset.id,
          payload: { mediaId: asset.id, purpose: asset.purpose },
        },
      });
    });
    await this.storage.delete(asset.uploadKey).catch(() => undefined);
  }

  private async reject(mediaId: string, uploadKey: string, reason: string): Promise<void> {
    await this.prisma.mediaAsset.update({
      where: { id: mediaId },
      data: { status: 'rejected', rejectReason: reason },
    });
    await this.storage.delete(uploadKey).catch(() => undefined);
  }

  private async onFailed(job: Job<MediaJob> | undefined, err: Error): Promise<void> {
    if (!job || err instanceof UnrecoverableError || err.name === 'UnrecoverableError') return;
    if (job.attemptsMade < (job.opts.attempts ?? 1)) return; // BullMQ will retry with backoff
    this.logger.error(
      `Media ${job.data.mediaId} failed after ${job.attemptsMade} attempts: ${err.message}`,
    );
    Sentry.captureMessage(`Media processing dead-lettered: ${job.data.mediaId}`, {
      level: 'error',
      extra: { error: err.message },
    });
    await this.deadLetter?.add('dead', {
      ...job.data,
      error: err.message,
      failedAt: new Date().toISOString(),
    });
    const asset = await this.prisma.mediaAsset.findUnique({ where: { id: job.data.mediaId } });
    if (asset && asset.status !== 'ready')
      await this.reject(asset.id, asset.uploadKey, 'processing_failed');
  }
}
