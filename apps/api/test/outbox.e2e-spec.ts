import type { INestApplication } from '@nestjs/common';
import { OutboxRelay } from '../src/outbox/outbox.relay.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp } from './support/app.js';

// A failing outbox row backs off between attempts and is parked (dead-lettered) after the
// last one instead of retrying forever; a parked row can be put back by hand.
describe('Outbox retries (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let relay: OutboxRelay;
  let fail = true;
  let calls = 0;

  beforeAll(async () => {
    ({ app } = await createTestApp());
    prisma = app.get(PrismaService);
    relay = app.get(OutboxRelay);
    relay.on('test.flaky', async () => {
      calls += 1;
      if (fail) throw new Error('provider down');
    });
  });
  afterAll(async () => {
    await prisma.outboxEvent.deleteMany({ where: { topic: 'test.flaky' } });
    await app.close();
  });

  it('backs off after a failure and does not retry before the next attempt time', async () => {
    const row = await prisma.outboxEvent.create({
      data: { topic: 'test.flaky', aggregateId: 'a1', payload: {} },
    });
    calls = 0;
    await relay.drain();
    const after = await prisma.outboxEvent.findUniqueOrThrow({ where: { id: row.id } });
    expect(after.attempts).toBe(1);
    expect(after.lastError).toContain('provider down');
    expect(after.nextAttemptAt!.getTime()).toBeGreaterThan(Date.now());
    await relay.drain();
    expect(calls).toBe(1);
  });

  it('parks a row after the last attempt and never runs it again', async () => {
    const row = await prisma.outboxEvent.create({
      data: {
        topic: 'test.flaky',
        aggregateId: 'a2',
        payload: {},
        attempts: OutboxRelay.MAX_ATTEMPTS - 1,
      },
    });
    calls = 0;
    await relay.drain();
    const dead = await prisma.outboxEvent.findUniqueOrThrow({ where: { id: row.id } });
    expect(dead.attempts).toBe(OutboxRelay.MAX_ATTEMPTS);
    expect(dead.deadAt).not.toBeNull();
    expect(dead.publishedAt).toBeNull();
    await prisma.outboxEvent.update({ where: { id: row.id }, data: { nextAttemptAt: null } });
    await relay.drain();
    expect(calls).toBe(1);

    // Put back by hand once the cause is fixed: it runs again and is published.
    fail = false;
    await prisma.outboxEvent.update({
      where: { id: row.id },
      data: { deadAt: null, attempts: 0, nextAttemptAt: null },
    });
    await relay.drain();
    const done = await prisma.outboxEvent.findUniqueOrThrow({ where: { id: row.id } });
    expect(done.publishedAt).not.toBeNull();
  });
});
