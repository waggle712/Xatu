import { Injectable } from '@nestjs/common';
import { HEAD_PERMISSIONS, type NoticeKind, type NoticesView, type Permission } from '@xatu/shared';
import { PrismaService } from '../../prisma/prisma.service.js';
import { LiveService } from './live.service.js';
import { CURRENT, type Tx } from './shared.js';

const PAGE = 30;
export interface Notice {
  kind: NoticeKind;
  title: string;
  body?: string | null;
  href: string;
}
type To = string | null | undefined | (string | null | undefined)[];
export type Tell = (to: To, notice: Notice) => void;

/**
 * Notices inside the console. Kept apart from the marketplace app's notifications: those go to
 * customers' phones, and a colleague's task has no place in a shopper's inbox.
 */
@Injectable()
export class NoticesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly live: LiveService,
  ) {}

  /**
   * Runs a change in one transaction. What it tells people is stored with it, and open consoles
   * refresh after it is saved. `everyone` when more than those told can see the change.
   */
  async change<T>(
    byUserId: string | null,
    run: (tx: Tx, tell: Tell) => Promise<T>,
    everyone = false,
  ): Promise<T> {
    const out: { userId: string; notice: Notice }[] = [];
    const tell: Tell = (to, notice) => {
      for (const userId of new Set([to].flat()))
        // Nobody needs a notice of what they did themselves.
        if (userId && userId !== byUserId) out.push({ userId, notice });
    };
    const result = await this.prisma.$transaction(async (tx) => {
      const r = await run(tx, tell);
      if (out.length > 0) await this.store(tx, out);
      return r;
    });
    await this.live.ping(
      everyone
        ? null
        : [...new Set([...out.map((o) => o.userId), ...(byUserId ? [byUserId] : [])])],
    );
    return result;
  }

  private async store(tx: Tx, out: { userId: string; notice: Notice }[]): Promise<void> {
    const prefs = await tx.peopleNoticePrefs.findMany({
      where: { userId: { in: out.map((o) => o.userId) } },
    });
    const muted = new Map(prefs.map((p) => [p.userId, p.muted]));
    await tx.peopleNotice.createMany({
      data: out
        .filter((o) => !muted.get(o.userId)?.includes(o.notice.kind))
        .map((o) => ({ userId: o.userId, ...o.notice })),
    });
  }

  /**
   * The accounts of those who can decide something about someone: their manager, their head and
   * holders of the permission. Super admins only when there is nobody else.
   */
  async deciders(
    tx: Tx,
    permission: Permission,
    about: { id: string; departmentId: string | null; managerId: string | null } | null,
  ): Promise<string[]> {
    const byHead = (HEAD_PERMISSIONS as readonly string[]).includes(permission);
    const people = await tx.employee.findMany({
      where: {
        ...CURRENT,
        userId: { not: null },
        ...(about ? { id: { not: about.id } } : {}),
        OR: [
          {
            permissions: {
              some: {
                permission,
                OR: [
                  { departmentId: null },
                  ...(about?.departmentId ? [{ departmentId: about.departmentId }] : []),
                ],
              },
            },
          },
          ...(about?.managerId ? [{ id: about.managerId }] : []),
          ...(about?.departmentId && byHead
            ? [{ headOf: { some: { id: about.departmentId, active: true } } }]
            : []),
        ],
      },
      select: { userId: true },
    });
    if (people.length > 0) return people.map((p) => p.userId!);
    const admins = await tx.staffMember.findMany({
      where: {
        role: 'super_admin',
        active: true,
        ...(about ? { NOT: { user: { employee: { id: about.id } } } } : {}),
      },
      select: { userId: true },
    });
    return admins.map((a) => a.userId);
  }

  async list(userId: string, cursor?: string): Promise<NoticesView> {
    const [found, unread, prefs] = await Promise.all([
      this.prisma.peopleNotice.findMany({
        where: { userId },
        orderBy: { id: 'desc' },
        take: PAGE + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      }),
      this.prisma.peopleNotice.count({ where: { userId, readAt: null } }),
      this.prisma.peopleNoticePrefs.findUnique({ where: { userId } }),
    ]);
    const items = found.slice(0, PAGE);
    return {
      unread,
      muted: (prefs?.muted ?? []) as NoticeKind[],
      items: items.map((n) => ({
        id: n.id,
        kind: n.kind as NoticeKind,
        title: n.title,
        body: n.body,
        href: n.href,
        readAt: n.readAt?.toISOString() ?? null,
        at: n.createdAt.toISOString(),
      })),
      nextCursor: found.length > PAGE ? items.at(-1)!.id : null,
    };
  }

  async read(userId: string, ids: string[] | null) {
    const { count } = await this.prisma.peopleNotice.updateMany({
      where: { userId, readAt: null, ...(ids ? { id: { in: ids } } : {}) },
      data: { readAt: new Date() },
    });
    return { read: count };
  }

  async setMuted(userId: string, muted: NoticeKind[]) {
    await this.prisma.peopleNoticePrefs.upsert({
      where: { userId },
      create: { userId, muted },
      update: { muted },
    });
    return { muted };
  }
}
