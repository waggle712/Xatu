import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type AdminCollectionsQuery,
  type AdminCollectionPage,
  type AdminCollectionView,
  type AdminCreateCollection,
  type AdminUpdateCollection,
  type Category,
  COLLECTION_MIN_PRODUCTS,
  type CollectionModeration,
  COLLECTIONS_PAGE_SIZE,
  COLLECTIONS_PER_SHOP,
  type CollectionSellerView,
  type CollectionsQuery,
  type CollectionView,
  type CreateCollection,
  type UpdateCollection,
} from '@xatu/shared';
import { decodeCursor, encodeCursor } from '../../common/cursor.js';
import { AppError } from '../../common/errors.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { StaffUser } from '../admin/staff.guard.js';
import { StaffService } from '../admin/staff.service.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { MEDIA_FILES_DELETE, MediaService } from '../media/media.service.js';
import { ProfilesService } from '../profiles/profiles.service.js';

const include = {
  products: { orderBy: { position: 'asc' } },
  category: { select: { slug: true } },
} satisfies Prisma.CollectionInclude;
type Row = Prisma.CollectionGetPayload<{ include: typeof include }>;

/**
 * Photos with product dots. A maker's collection holds only their own live products and waits for
 * staff each time it is posted or changed; staff can use any live product. Buyers see a live
 * collection only while at least COLLECTION_MIN_PRODUCTS of its products can be seen, and never a
 * dot for a product they can't open. Owns collections and collection_products.
 */
@Injectable()
export class CollectionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogService,
    private readonly profiles: ProfilesService,
    private readonly media: MediaService,
    private readonly staff: StaffService,
  ) {}

  // ───────────────────────────── Buyers ─────────────────────────────

  async list(query: CollectionsQuery): Promise<{ items: CollectionView[] }> {
    const rows = await this.prisma.collection.findMany({
      where: {
        ...visible,
        ...(query.category ? { category: { slug: query.category } } : {}),
        ...(query.shop ? { seller: { handle: query.shop, status: 'active' } } : {}),
      },
      include,
      orderBy: [{ position: 'asc' }, { createdAt: 'desc' }, { id: 'desc' }],
      take: COLLECTIONS_PAGE_SIZE,
    });
    return { items: await this.views(rows) };
  }

  async one(id: string): Promise<CollectionView> {
    const row = await this.prisma.collection.findFirst({ where: { id, ...visible }, include });
    const [view] = row ? await this.views([row]) : [];
    if (!view) throw notFound();
    return view;
  }

  private async views(rows: Row[]): Promise<CollectionView[]> {
    const ids = [...new Set(rows.flatMap((r) => r.products.map((p) => p.productId)))];
    const [cards, sellerOf, photos] = await Promise.all([
      this.catalog.reelProducts(ids),
      this.catalog.sellerIds(ids),
      this.media.imagesFor(rows.map((r) => r.photoMediaId)),
    ]);
    const shops = await this.profiles.publicSellers([
      ...new Set([...sellerOf.values(), ...rows.flatMap((r) => (r.sellerId ? [r.sellerId] : []))]),
    ]);
    return rows.flatMap((r): CollectionView[] => {
      const photo = photos.get(r.photoMediaId);
      const products = r.products.flatMap((p) => {
        const card = cards.get(p.productId);
        const shop = shops.get(sellerOf.get(p.productId) ?? '');
        // A paused shop takes no orders, so its products leave the photo (as they leave the feed).
        return card && shop?.acceptingOrders
          ? [{ ...card, shopName: shop.businessName, x: p.x, y: p.y }]
          : [];
      });
      if (!photo || products.length < COLLECTION_MIN_PRODUCTS) return [];
      const shop = r.sellerId ? shops.get(r.sellerId) : undefined;
      return [
        {
          id: r.id,
          titleEn: r.titleEn,
          titleTa: r.titleTa,
          bodyEn: r.bodyEn,
          bodyTa: r.bodyTa,
          photo,
          category: r.category,
          shop: shop
            ? { handle: shop.handle, businessName: shop.businessName, verified: shop.verified }
            : null,
          products,
        },
      ];
    });
  }

  // ───────────────────────────── Makers ─────────────────────────────

  async listOwn(userId: string): Promise<{ items: CollectionSellerView[] }> {
    const sellerId = await this.profiles.ownedShopId(userId);
    if (!sellerId) return { items: [] };
    const rows = await this.prisma.collection.findMany({
      where: { sellerId, deletedAt: null },
      include,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: COLLECTIONS_PER_SHOP,
    });
    return { items: await this.ownerViews(rows) };
  }

  async create(userId: string, input: CreateCollection): Promise<CollectionSellerView> {
    const shop = await this.profiles.ownerShop(userId);
    if (!shop || shop.status !== 'active') {
      throw new AppError(
        'shop_not_active',
        'Only an active shop can post this.',
        HttpStatus.FORBIDDEN,
      );
    }
    await this.media.requireReady(userId, input.photoId, 'collection_photo');
    await this.requireProducts(input.products, shop.id);
    await this.requireCategory(input.categoryId);
    const row = await oncePerPhoto(() =>
      this.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`collections:${shop.id}`}))`;
        const have = await tx.collection.count({ where: { sellerId: shop.id, deletedAt: null } });
        if (have >= COLLECTIONS_PER_SHOP) {
          throw new AppError(
            'collection_limit',
            'You have the most photos a shop can have. Delete one first.',
            HttpStatus.CONFLICT,
          );
        }
        return tx.collection.create({
          data: {
            ...data(input),
            photoMediaId: input.photoId,
            sellerId: shop.id,
            createdById: userId,
          },
          include,
        });
      }),
    );
    return (await this.ownerViews([row]))[0]!;
  }

  /** Any change goes back to staff before buyers see it again. */
  async update(userId: string, id: string, input: UpdateCollection): Promise<CollectionSellerView> {
    const own = await this.own(userId, id);
    await this.requireProducts(input.products, own.sellerId!);
    await this.requireCategory(input.categoryId);
    const row = await this.prisma.$transaction(async (tx) => {
      // Read again under the lock: staff may have removed it, or the maker deleted it, meanwhile.
      const now = await this.lock(tx, id);
      if (now.moderationStatus === 'removed') throw removed();
      await tx.collectionProduct.deleteMany({ where: { collectionId: id } });
      return tx.collection.update({
        where: { id },
        data: { ...data(input), moderationStatus: 'pending', heldReason: null },
        include,
      });
    });
    return (await this.ownerViews([row]))[0]!;
  }

  async remove(userId: string, id: string): Promise<void> {
    await this.own(userId, id);
    await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, id);
      const row = await tx.collection.update({ where: { id }, data: { deletedAt: new Date() } });
      await this.dropPhoto(tx, row);
    });
  }

  // ───────────────────────────── Staff ─────────────────────────────

  async listForStaff(query: AdminCollectionsQuery): Promise<AdminCollectionPage> {
    const after = query.cursor === undefined ? null : decodeCursor(query.cursor);
    const rows = await this.prisma.collection.findMany({
      where: {
        deletedAt: null,
        ...(query.status ? { moderationStatus: query.status } : {}),
        ...(after
          ? {
              OR: [
                { createdAt: { lt: after.createdAt } },
                { createdAt: after.createdAt, id: { lt: after.id } },
              ],
            }
          : {}),
      },
      include,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: COLLECTIONS_PAGE_SIZE + 1,
    });
    const page = rows.slice(0, COLLECTIONS_PAGE_SIZE);
    const last = page[page.length - 1];
    return {
      items: await this.staffViews(page),
      nextCursor: rows.length > COLLECTIONS_PAGE_SIZE && last ? encodeCursor(last) : null,
    };
  }

  categories(): Promise<Category[]> {
    return this.profiles.listCategories();
  }

  async oneForStaff(id: string): Promise<AdminCollectionView> {
    const row = await this.prisma.collection.findFirst({ where: { id, deletedAt: null }, include });
    if (!row) throw notFound();
    return (await this.staffViews([row]))[0]!;
  }

  /** Made by staff: starts hidden (pending) until someone approves it. */
  async staffCreate(by: StaffUser, input: AdminCreateCollection): Promise<AdminCollectionView> {
    await this.media.requireReady(by.userId, input.photoId, 'collection_photo');
    await this.requireProducts(input.products);
    await this.requireCategory(input.categoryId);
    const row = await oncePerPhoto(() =>
      this.prisma.$transaction(async (tx) => {
        const created = await tx.collection.create({
          data: {
            ...data(input),
            position: input.position,
            photoMediaId: input.photoId,
            createdById: by.userId,
          },
          include,
        });
        await this.staff.audit(tx, {
          adminId: by.userId,
          action: 'collection.create',
          targetType: 'collection',
          targetId: created.id,
          before: null,
          after: summary(input),
          reason: 'New photo with products',
        });
        return created;
      }),
    );
    return (await this.staffViews([row]))[0]!;
  }

  /** Staff edits keep its state: they are the ones who approve it. */
  async staffUpdate(
    by: StaffUser,
    id: string,
    input: AdminUpdateCollection,
  ): Promise<AdminCollectionView> {
    const before = await this.prisma.collection.findFirst({
      where: { id, deletedAt: null },
      include,
    });
    if (!before) throw notFound();
    await this.requireProducts(input.products, before.sellerId ?? undefined);
    await this.requireCategory(input.categoryId);
    const row = await this.prisma.$transaction(async (tx) => {
      const now = await this.lock(tx, id);
      if (now.moderationStatus === 'removed') throw removed();
      await tx.collectionProduct.deleteMany({ where: { collectionId: id } });
      const updated = await tx.collection.update({
        where: { id },
        data: { ...data(input), position: input.position },
        include,
      });
      await this.staff.audit(tx, {
        adminId: by.userId,
        action: 'collection.update',
        targetType: 'collection',
        targetId: id,
        before: summary(before),
        after: summary(input),
        reason: 'Changed the text, products or dots',
      });
      return updated;
    });
    return (await this.staffViews([row]))[0]!;
  }

  /**
   * `seen` is the version staff looked at (its updatedAt): if the maker changed it since, nothing
   * is decided and staff look again. Removing is final and deletes the photo's files.
   */
  async moderate(
    by: StaffUser,
    id: string,
    { status: to, reason, seen }: CollectionModeration,
  ): Promise<AdminCollectionView> {
    const row = await this.prisma.$transaction(async (tx) => {
      const { updatedAt, ...before } = await this.lock(tx, id);
      if (before.moderationStatus === 'removed') throw removed();
      if (updatedAt.toISOString() !== seen) {
        throw new AppError(
          'collection_changed',
          'It was changed after you opened it. Look at it again, then decide.',
          HttpStatus.CONFLICT,
        );
      }
      const heldReason = to === 'live' ? null : reason;
      const updated = await tx.collection.update({
        where: { id },
        data: { moderationStatus: to, heldReason },
        include,
      });
      await this.staff.audit(tx, {
        adminId: by.userId,
        action: 'collection.moderation',
        targetType: 'collection',
        targetId: id,
        before,
        after: { moderationStatus: to, heldReason },
        reason,
      });
      if (to === 'removed') await this.dropPhoto(tx, updated);
      return updated;
    });
    return (await this.staffViews([row]))[0]!;
  }

  // ───────────────────────────── Internals ─────────────────────────────

  /** Holds the row until the transaction ends, so an edit and a decision can't cross. */
  private async lock(tx: Prisma.TransactionClient, id: string) {
    await tx.$queryRaw`SELECT id FROM collections WHERE id = ${id}::uuid FOR UPDATE`;
    const row = await tx.collection.findFirst({
      where: { id, deletedAt: null },
      select: { moderationStatus: true, heldReason: true, updatedAt: true },
    });
    if (!row) throw notFound();
    return row;
  }

  /** Its photo's files go, through the outbox. No other collection can be using them. */
  private async dropPhoto(
    tx: Prisma.TransactionClient,
    c: { id: string; photoMediaId: string },
  ): Promise<void> {
    await tx.outboxEvent.create({
      data: {
        topic: MEDIA_FILES_DELETE,
        aggregateId: c.id,
        payload: { mediaIds: [c.photoMediaId] },
      },
    });
  }

  private async own(userId: string, id: string): Promise<Row> {
    const sellerId = await this.profiles.ownedShopId(userId);
    const row = sellerId
      ? await this.prisma.collection.findFirst({
          where: { id, sellerId, deletedAt: null },
          include,
        })
      : null;
    if (!row) throw notFound();
    return row;
  }

  /** Every product must be one buyers can see; for a maker's photo, one of their own. */
  private async requireProducts(
    products: { productId: string }[],
    sellerId?: string,
  ): Promise<void> {
    const found = await this.catalog.reelProducts(
      products.map((p) => p.productId),
      sellerId,
    );
    if (found.size !== products.length) {
      throw new AppError(
        'invalid_products',
        sellerId
          ? 'Mark only your own products that are live.'
          : 'Mark only products that are live.',
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  private async requireCategory(id: string | null): Promise<void> {
    if (id && (await this.prisma.category.count({ where: { id } })) === 0) {
      throw new AppError('category_not_found', 'Choose a category.', HttpStatus.BAD_REQUEST);
    }
  }

  private async ownerViews(rows: Row[]): Promise<CollectionSellerView[]> {
    if (rows.length === 0) return [];
    const ids = [...new Set(rows.flatMap((r) => r.products.map((p) => p.productId)))];
    const [cards, lines, photos, shops] = await Promise.all([
      this.catalog.reelProducts(ids),
      this.catalog.staffProductLines(ids),
      this.media.imagesFor(rows.map((r) => r.photoMediaId)),
      this.profiles.publicSellers(rows.flatMap((r) => (r.sellerId ? [r.sellerId] : []))),
    ]);
    return rows.map((r) => {
      const shop = r.sellerId ? shops.get(r.sellerId) : undefined;
      return {
        id: r.id,
        titleEn: r.titleEn,
        titleTa: r.titleTa,
        bodyEn: r.bodyEn,
        bodyTa: r.bodyTa,
        photo: photos.get(r.photoMediaId) ?? null,
        category: r.category,
        categoryId: r.categoryId,
        shop: shop
          ? { handle: shop.handle, businessName: shop.businessName, verified: shop.verified }
          : null,
        status: r.moderationStatus,
        heldReason: r.heldReason,
        products: r.products.map((p) => {
          const card = cards.get(p.productId);
          return {
            id: p.productId,
            title: card?.title ?? lines.get(p.productId)?.title ?? null,
            titleTa: card?.titleTa ?? null,
            imageUrl: card?.imageUrl ?? null,
            visible: card !== undefined,
            x: p.x,
            y: p.y,
          };
        }),
        createdAt: r.createdAt.toISOString(),
      };
    });
  }

  private async staffViews(rows: Row[]): Promise<AdminCollectionView[]> {
    const views = await this.ownerViews(rows);
    return views.map((v, i) => ({
      ...v,
      position: rows[i]!.position,
      updatedAt: rows[i]!.updatedAt.toISOString(),
    }));
  }
}

/** What buyers may see: approved, not deleted, and from staff or an active shop. */
const visible = {
  deletedAt: null,
  moderationStatus: 'live',
  OR: [{ sellerId: null }, { seller: { status: 'active' } }],
} satisfies Prisma.CollectionWhereInput;

/** The fields staff and makers fill in, as columns. */
const data = (input: UpdateCollection) => ({
  titleEn: input.titleEn,
  titleTa: input.titleTa,
  bodyEn: input.bodyEn,
  bodyTa: input.bodyTa,
  categoryId: input.categoryId,
  products: {
    create: input.products.map((p, position) => ({
      productId: p.productId,
      position,
      x: p.x,
      y: p.y,
    })),
  },
});

const summary = (c: {
  titleEn: string;
  position: number;
  products: { productId: string; x: number | null; y: number | null }[];
}) => ({
  titleEn: c.titleEn,
  position: c.position,
  products: c.products.map((p) => ({ productId: p.productId, x: p.x, y: p.y })),
});

/** The database allows a photo in one collection only; says so in words when it is used again. */
async function oncePerPhoto<T>(create: () => Promise<T>): Promise<T> {
  try {
    return await create();
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw new AppError(
        'photo_in_use',
        'This photo is already used. Upload it again to use it here.',
        HttpStatus.CONFLICT,
      );
    }
    throw err;
  }
}

const removed = () =>
  new AppError(
    'collection_removed',
    'Staff removed this photo, so it can’t be changed.',
    HttpStatus.CONFLICT,
  );

const notFound = () =>
  new AppError('collection_not_found', 'This photo is not available.', HttpStatus.NOT_FOUND);
