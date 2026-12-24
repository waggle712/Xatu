import type { INestApplication } from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import type { Redis } from 'ioredis';
import { MediaService } from '../src/modules/media/media.service.js';
import { addCapped, bullConnection, FINISHED_JOBS, QUEUES } from '../src/queue/queue.js';
import { createTestApp } from './support/app.js';

// Redis refuses writes once it is full, and then nobody can sign in (rate limits are counted
// there). So no queue may keep its finished jobs for ever: the outbox relay alone makes 43,200 a day.
describe('Finished jobs (e2e)', () => {
  let app: INestApplication;
  let connection: Redis;

  beforeAll(async () => {
    ({ app } = await createTestApp());
    connection = bullConnection();
  });
  afterAll(async () => {
    await connection.quit();
    await app.close();
  });

  it('every repeating job says how many finished ones to keep', async () => {
    const keepsAll: string[] = [];
    let seen = 0;
    for (const name of Object.values(QUEUES)) {
      const queue = new Queue(name, { connection });
      for (const s of await queue.getJobSchedulers()) {
        seen += 1;
        const { removeOnComplete, removeOnFail } = s.template?.opts ?? {};
        if (!removeOnComplete || !removeOnFail) keepsAll.push(`${name}: ${s.key}`);
      }
      await queue.close();
    }
    expect(seen).toBeGreaterThan(15);
    expect(keepsAll).toEqual([]);
  });

  it('keeps a limited number of failed uploads', () => {
    expect(app.get(MediaService).queue.defaultJobOptions.removeOnFail).toEqual(
      FINISHED_JOBS.removeOnFail,
    );
  });

  it('a list nobody works off keeps only its newest entries', async () => {
    const queue = new Queue('test-capped', { connection });
    for (let n = 1; n <= 8; n++) await addCapped(queue, 'dead', { n }, 5);
    const left = (await queue.getWaiting()).map((j) => j.data.n as number);
    expect(left.sort()).toEqual([4, 5, 6, 7, 8]);
    await queue.obliterate({ force: true });
    await queue.close();
  });

  it('clears an old pile of finished jobs as soon as one more finishes', async () => {
    const name = 'test-finished-jobs';
    const keep = FINISHED_JOBS.removeOnComplete.count;
    const before = new Queue(name, { connection });
    const worker = new Worker(name, async () => undefined, {
      connection: bullConnection(),
      concurrency: 50,
    });
    await before.addBulk(Array.from({ length: keep + 200 }, () => ({ name: 'old', data: {} })));
    await vi.waitFor(async () => expect(await before.getCompletedCount()).toBe(keep + 200), 15_000);

    const queue = new Queue(name, { connection, defaultJobOptions: FINISHED_JOBS });
    await queue.add('new', {});
    await vi.waitFor(async () => expect(await queue.getCompletedCount()).toBe(keep), 15_000);

    await worker.close();
    await queue.obliterate({ force: true });
    await before.close();
    await queue.close();
  });
});
