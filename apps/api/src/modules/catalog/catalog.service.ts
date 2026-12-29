import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type CustomisationSnapshot,
  type CustomiseSettings,
  canTransitionProduct,
  type CreateProductRequest,
  type FulfilmentMode,
  fromPrice,
  type Image,
  isProductPublic,
  moderationOnPublish,
  type ModerationStatus,
  type ProductCard,
  type ProductDraft,
  type ProductPage,
  type ProductStatus,
  MAX_SAVED_PRODUCTS,
  type PublicProduct,
  publishProblems,
  type SavedProductCard,
  type SellerProduct,
  type SellerProductCard,
  type VariantAttributes,
  variantAttributesSchema,
  type VariantInput,
  isBuyableBy,
  MAX_LEAD_TIME_DAYS,
} from '@xatu/shared';
import { AnalyticsService } from '../../analytics/analytics.service.js';
import { AppError } from '../../common/errors.js';
import { paiseToBigInt, paiseToNumber } from '../../common/money.js';
import {
  Prisma,
  type Product,
  type ProductMedia,
  type ProductVariant,
  type StockMovementReason,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { MediaService } from '../media/media.service.js';
import { KycService } from '../profiles/kyc.service.js';
import { type OwnerShop, ProfilesService } from '../profiles/profiles.service.js';
import { APP_NAME } from '@xatu/config/brand';

type Tx = Prisma.TransactionClient;
type ProductRow = Product & { variants: ProductVariant[]; media: ProductMedia[] };

const PAGE_SIZE = 20;
const SELLER_LIST_LIMIT = 200;
const withChildren = {
  variants: { where: { deletedAt: null }, orderBy: { position: 'asc' } },
  media: { orderBy: { position: 'asc' } },
} satisfies Prisma.ProductInclude;

/**
 * Catalog: products, variants, photos and stock. Every seller action checks that the product
 * belongs to the caller's shop; every stock change happens under a row lock with an append-only
 * stock_movements row. Shops and media are reached only through their modules' services.
 */
@Injectable()
export class CatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly profiles: ProfilesService,
    private readonly media: MediaService,
    private readonly analytics: AnalyticsService,
    private readonly kyc: KycService,
  ) {}

  private async requiresFssai(categoryId: string): Promise<boolean> {
    const c = await this.prisma.category.findUnique({
      where: { id: categoryId },
      select: { requiresFssai: true },
    });
    return c?.requiresFssai ?? false;
  }

  /**
   * Staff (reports queue, prompt 19): hide a listing from buyers at once. Never undone by the
   * seller; the admin console can restore it (prompt 20).
   */
  async holdProduct(productId: string): Promise<{ before: string; after: string } | null> {
    const p = await this.prisma.product.findUnique({
      where: { id: productId },
      select: { moderationStatus: true },
    });
    if (!p) return null;
    await this.prisma.product.update({
      where: { id: productId },
      data: { moderationStatus: 'held' },
    });
    return { before: p.moderationStatus, after: 'held' };
  }

  /**
   * True while staff allow this listing. The row stays share-locked until the caller's transaction
   * ends, so a take-down can't slip in between this check and what the caller writes.
   */
  async allowedTx(tx: Tx, productId: string): Promise<boolean> {
    const rows = await tx.$queryRaw<{ ok: boolean }[]>`
      SELECT moderation_status::text = 'live' AS ok FROM products
      WHERE id = ${productId}::uuid FOR SHARE`;
    return rows[0]?.ok ?? false;
  }

  /** Staff moderation (admin console, prompt 20), inside the caller's transaction. */
  async staffModerateTx(
    tx: Tx,
    productId: string,
    to: 'live' | 'held' | 'removed',
  ): Promise<{ before: string; after: string } | null> {
    const rows = await tx.$queryRaw<{ moderation_status: string }[]>`
      SELECT moderation_status FROM products WHERE id = ${productId}::uuid FOR UPDATE`;
    const before = rows[0]?.moderation_status;
    if (!before) return null;
    if (before === to) {
      throw new AppError(
        'moderation_unchanged',
        `The product is already ${to}.`,
        HttpStatus.CONFLICT,
      );
    }
    await tx.product.update({ where: { id: productId }, data: { moderationStatus: to } });
    return { before, after: to };
  }

  // ───────────────────────────── Seller ─────────────────────────────

  /** Creates a draft. Idempotent on the app-made id, so a retried request returns the same draft. */
  async create(userId: string, input: CreateProductRequest): Promise<SellerProduct> {
    const shop = await this.requireShop(userId);
    const existing = await this.prisma.product.findUnique({ where: { id: input.id } });
    if (existing) return this.existingDraft(userId, shop, existing);

    const { id, ...draft } = input;
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.product.create({
          data: {
            id,
            sellerId: shop.id,
            categoryId: shop.categoryId,
            fulfilmentModes: shop.offeredModes.length > 0 ? [shop.offeredModes[0]!] : ['pickup'],
          },
        });
        await this.applyDraft(tx, userId, shop, id, draft);
        await this.outbox(tx, 'catalog.product_created', id, { productId: id, sellerId: shop.id });
      });
    } catch (err) {
      // Two identical creates raced: the loser returns the winner's draft.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        const winner = await this.prisma.product.findUnique({ where: { id } });
        if (winner) return this.existingDraft(userId, shop, winner);
      }
      throw err;
    }
    this.analytics.capture(userId, 'product_draft_started', { product_id: id, seller_id: shop.id });
    return this.getOwn(userId, id);
  }

  async listOwn(userId: string, archived: boolean): Promise<SellerProductCard[]> {
    const shop = await this.profiles.ownerShop(userId);
    if (!shop) return [];
    const rows = await this.prisma.product.findMany({
      where: {
        sellerId: shop.id,
        status: archived ? 'archived' : { notIn: ['archived', 'custom', 'preorder'] },
      },
      include: withChildren,
      orderBy: { updatedAt: 'desc' },
      take: SELLER_LIST_LIMIT,
    });
    const images = await this.media.imagesFor(rows.flatMap((r) => r.media.map((m) => m.mediaId)));
    return rows.map((row) => ({
      ...this.card(row, images),
      title: row.title,
      status: row.status,
      moderationStatus: row.moderationStatus,
      totalStock: row.variants.reduce((sum, v) => sum + v.stock, 0),
    }));
  }

  async getOwn(userId: string, productId: string): Promise<SellerProduct> {
    return this.toSellerProduct(await this.loadOwned(userId, productId));
  }

  /** Autosave. Live products stay complete: an edit that would break a listing is refused. */
  async update(userId: string, productId: string, patch: ProductDraft): Promise<SellerProduct> {
    const { shop, product } = await this.loadOwnedWithShop(userId, productId);
    if (product.status === 'archived') {
      throw new AppError(
        'product_archived',
        'Restore this product before editing it.',
        HttpStatus.CONFLICT,
      );
    }
    await this.prisma.$transaction(async (tx) => {
      await this.applyDraft(tx, userId, shop, product.id, patch);
      if (product.status === 'active' || product.status === 'paused') {
        const problems = publishProblems(await this.readinessOf(tx, product.id));
        if (problems.length > 0) {
          throw new AppError(
            'product_incomplete',
            'A live product needs a photo, a name, a category and a price.',
            HttpStatus.UNPROCESSABLE_ENTITY,
            { missing: problems },
          );
        }
      }
      await this.outbox(tx, 'catalog.product_updated', product.id, {
        productId: product.id,
        fields: Object.keys(patch),
      });
    });
    return this.getOwn(userId, product.id);
  }

  // ── Customise this product ──

  /** What buyers may change on this product, with the fee and days. Open requests keep theirs. */
  async setCustomise(
    userId: string,
    productId: string,
    input: CustomiseSettings,
  ): Promise<SellerProduct> {
    const product = await this.loadOwned(userId, productId);
    if (product.status === 'archived') {
      throw new AppError(
        'product_archived',
        'Restore this product before editing it.',
        HttpStatus.CONFLICT,
      );
    }
    const data = {
      ...input,
      options: input.options,
      text: input.text ?? Prisma.DbNull,
      feePaise: paiseToBigInt(input.feePaise),
    };
    await this.prisma.$transaction(async (tx) => {
      await tx.productCustomise.upsert({
        where: { productId: product.id },
        create: { productId: product.id, ...data },
        update: data,
      });
      await this.outbox(tx, 'catalog.product_updated', product.id, {
        productId: product.id,
        fields: ['customise'],
      });
    });
    return this.getOwn(userId, product.id);
  }

  /** A live product its maker takes custom orders for, with one of its options; else null. */
  async customisable(productId: string, variantId: string): Promise<CustomisableProduct | null> {
    const row = await this.prisma.product.findUnique({
      where: { id: productId },
      include: { ...withChildren, customise: true },
    });
    const variant = row?.variants.find((v) => v.id === variantId);
    if (!row?.title || !row.customise?.enabled || !variant || !isProductPublic(row)) return null;
    return {
      sellerId: row.sellerId,
      title: row.title,
      variantLabel: variant.label,
      basePaise: paiseToNumber(variant.pricePaise),
      settings: toCustomiseSettings(row.customise),
    };
  }

  /** Replaces the photo list (order = display order; the first is the cover). */
  async setPhotos(userId: string, productId: string, mediaIds: string[]): Promise<SellerProduct> {
    const product = await this.loadOwned(userId, productId);
    if (product.status === 'archived') {
      throw new AppError(
        'product_archived',
        'Restore this product before editing it.',
        HttpStatus.CONFLICT,
      );
    }
    if (mediaIds.length === 0 && (product.status === 'active' || product.status === 'paused')) {
      throw new AppError(
        'photo_required',
        'A live product needs at least one photo.',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
    await this.media.requireReadyMany(userId, mediaIds, 'product_photo');
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.productMedia.deleteMany({ where: { productId: product.id } });
        if (mediaIds.length > 0) {
          await tx.productMedia.createMany({
            data: mediaIds.map((mediaId, position) => ({
              productId: product.id,
              mediaId,
              position,
            })),
          });
        }
        await tx.product.update({ where: { id: product.id }, data: { updatedAt: new Date() } });
        await this.outbox(tx, 'catalog.product_photos_changed', product.id, {
          productId: product.id,
          count: mediaIds.length,
        });
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new AppError(
          'photo_in_use',
          'One of these photos is already on another product.',
          HttpStatus.CONFLICT,
        );
      }
      throw err;
    }
    return this.getOwn(userId, product.id);
  }

  /** Sets one variant's stock (the − / + stepper and the stock list). */
  async setStock(
    userId: string,
    productId: string,
    variantId: string,
    stock: number,
    stockBefore: number,
  ): Promise<SellerProduct> {
    const product = await this.loadOwned(userId, productId);
    // The variant must belong to THIS product; another product's variant id is "not found".
    const variant = product.variants.find((v) => v.id === variantId);
    if (!variant) {
      throw new AppError('variant_not_found', 'This option does not exist.', HttpStatus.NOT_FOUND);
    }
    await this.prisma.$transaction(async (tx) => {
      await this.setStockLocked(tx, variant.id, stock, 'seller_set', userId, stockBefore);
    });
    return this.getOwn(userId, product.id);
  }

  async publish(userId: string, productId: string): Promise<SellerProduct> {
    return this.goLive(userId, productId, 'draft');
  }

  async resume(userId: string, productId: string): Promise<SellerProduct> {
    return this.goLive(userId, productId, 'paused');
  }

  async pause(userId: string, productId: string): Promise<SellerProduct> {
    const product = await this.loadOwned(userId, productId);
    await this.transition(product, 'paused');
    return this.getOwn(userId, product.id);
  }

  async archive(userId: string, productId: string): Promise<SellerProduct> {
    const product = await this.loadOwned(userId, productId);
    await this.transition(product, 'archived');
    return this.getOwn(userId, product.id);
  }

  async restore(userId: string, productId: string): Promise<SellerProduct> {
    const product = await this.loadOwned(userId, productId);
    await this.transition(product, 'draft');
    return this.getOwn(userId, product.id);
  }

  // ───────────────────────────── Buyers ─────────────────────────────

  async getPublic(productId: string): Promise<PublicProduct> {
    const row = await this.prisma.product.findUnique({
      where: { id: productId },
      include: {
        ...withChildren,
        category: { select: { slug: true, nameEn: true, nameTa: true } },
        customise: true,
      },
    });
    const maker = row
      ? (await this.profiles.publicSellers([row.sellerId])).get(row.sellerId)
      : null;
    if (!row || !maker || !isProductPublic(row) || !row.title || row.variants.length === 0) {
      throw new AppError(
        'product_not_found',
        'This product is not available.',
        HttpStatus.NOT_FOUND,
      );
    }
    const [images, held] = await Promise.all([
      this.media.imagesFor(row.media.map((m) => m.mediaId)),
      heldUnits(this.prisma, variantIdsOf([row])),
    ]);
    return {
      id: row.id,
      title: row.title,
      titleTa: row.titleTa,
      description: row.description,
      descriptionTa: row.descriptionTa,
      category: row.category,
      madeToOrder: row.madeToOrder,
      leadTimeDays: row.leadTimeDays,
      // Never offer a mode the shop has since turned off.
      fulfilmentModes: row.fulfilmentModes.filter((m) => maker.offeredModes.includes(m)),
      variants: row.variants.map((v) => toBuyerVariantView(v, held)),
      photos: row.media.flatMap((m) => images.get(m.mediaId) ?? []),
      maker: {
        handle: maker.handle,
        businessName: maker.businessName,
        verified: maker.verified,
        areaName: maker.areaName,
        city: maker.city,
        acceptingOrders: maker.acceptingOrders,
      },
      customise: row.customise?.enabled ? toCustomiseSettings(row.customise) : null,
    };
  }

  /** For staff looking at a reel: every tagged product by id, whatever its status. */
  async staffProductLines(
    ids: string[],
  ): Promise<
    Map<string, { id: string; title: string | null; status: string; moderationStatus: string }>
  > {
    if (ids.length === 0) return new Map();
    const rows = await this.prisma.product.findMany({
      where: { id: { in: ids } },
      select: { id: true, title: true, status: true, moderationStatus: true },
    });
    return new Map(rows.map((r) => [r.id, r]));
  }

  /** Which shop each product belongs to. */
  async sellerIds(ids: string[]): Promise<Map<string, string>> {
    if (ids.length === 0) return new Map();
    const rows = await this.prisma.product.findMany({
      where: { id: { in: ids } },
      select: { id: true, sellerId: true },
    });
    return new Map(rows.map((r) => [r.id, r.sellerId]));
  }

  /**
   * For reels: the products among `ids` that buyers can see (active and live, with a title and a
   * variant), optionally only those of one shop. Anything else is simply missing from the result.
   */
  async reelProducts(
    ids: string[],
    sellerId?: string,
  ): Promise<
    Map<
      string,
      {
        id: string;
        title: string;
        titleTa: string | null;
        priceFromPaise: string;
        hasOptions: boolean;
        imageUrl: string | null;
      }
    >
  > {
    if (ids.length === 0) return new Map();
    const rows = await this.prisma.product.findMany({
      where: {
        id: { in: ids },
        ...(sellerId ? { sellerId } : {}),
        status: 'active',
        moderationStatus: 'live',
        title: { not: null },
        variants: { some: { deletedAt: null } },
      },
      include: withChildren,
    });
    const images = await this.media.imagesFor(
      rows.flatMap((r) => r.media.slice(0, 1).map((m) => m.mediaId)),
    );
    return new Map(
      rows.map((row) => {
        const first = row.media[0];
        return [
          row.id,
          {
            id: row.id,
            title: row.title!,
            titleTa: row.titleTa,
            priceFromPaise: String(fromPrice(row.variants.map(toVariantView))),
            hasOptions: row.variants.length > 1,
            imageUrl: (first && images.get(first.mediaId)?.urls.card) ?? null,
          },
        ];
      }),
    );
  }

  /** Live products of a public shop, newest first. Keyset paging on (published_at, id). */
  async listShop(handle: string, cursor: string | undefined): Promise<ProductPage<ProductCard>> {
    const after = cursor === undefined ? null : decodeCursor(cursor);
    const sellerId = await this.profiles.publicSellerId(handle);
    if (!sellerId) {
      throw new AppError('shop_not_found', 'This shop is not available.', HttpStatus.NOT_FOUND);
    }
    const rows = await this.prisma.product.findMany({
      where: {
        sellerId,
        status: 'active',
        moderationStatus: 'live',
        title: { not: null },
        publishedAt: { not: null },
        variants: { some: { deletedAt: null } },
        ...(after
          ? {
              OR: [
                { publishedAt: { lt: after.publishedAt } },
                { publishedAt: after.publishedAt, id: { lt: after.id } },
              ],
            }
          : {}),
      },
      include: withChildren,
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
      take: PAGE_SIZE + 1,
    });
    const page = rows.slice(0, PAGE_SIZE);
    const [images, held] = await Promise.all([
      this.media.imagesFor(page.flatMap((r) => r.media.map((m) => m.mediaId))),
      heldUnits(this.prisma, variantIdsOf(page)),
    ]);
    return {
      items: page.map((row) => ({ ...this.card(row, images, held), title: row.title! })),
      nextCursor: rows.length > PAGE_SIZE ? encodeCursor(page[page.length - 1]!) : null,
    };
  }

  // ───────────────────────────── Saved products (heart) ─────────────────────────────

  /**
   * Saves a product for a buyer. Safe to repeat. Only products buyers can see can be newly
   * saved; a product already saved stays a quiet no-op even if it has since been hidden.
   */
  async save(userId: string, productId: string): Promise<void> {
    const existing = await this.prisma.savedProduct.findUnique({
      where: { userId_productId: { userId, productId } },
    });
    if (existing) return;
    if (!(await this.publicProductSellerId(productId))) {
      throw new AppError(
        'product_not_found',
        'This product is not available.',
        HttpStatus.NOT_FOUND,
      );
    }
    if ((await this.prisma.savedProduct.count({ where: { userId } })) >= MAX_SAVED_PRODUCTS) {
      throw new AppError(
        'saved_list_full',
        `You can save up to ${MAX_SAVED_PRODUCTS} products. Remove some to save more.`,
        HttpStatus.CONFLICT,
      );
    }
    await this.prisma.$transaction(async (tx) => {
      // ON CONFLICT DO NOTHING: a parallel save of the same product writes one row and one event.
      const { count } = await tx.savedProduct.createMany({
        data: { userId, productId },
        skipDuplicates: true,
      });
      if (count === 1) await this.outbox(tx, 'product.saved', productId, { productId, userId });
    });
  }

  async unsave(userId: string, productId: string): Promise<void> {
    await this.prisma.savedProduct.deleteMany({ where: { userId, productId } });
  }

  /** Ids of every product the buyer saved (hidden ones too, so hearts stay right). */
  async savedProductIds(userId: string): Promise<string[]> {
    const rows = await this.prisma.savedProduct.findMany({
      where: { userId },
      select: { productId: true },
      orderBy: { createdAt: 'desc' },
      take: MAX_SAVED_PRODUCTS,
    });
    return rows.map((r) => r.productId);
  }

  /** The buyer's Saved list, newest first: only products buyers can still see. */
  async listSaved(
    userId: string,
    cursor: string | undefined,
  ): Promise<ProductPage<SavedProductCard>> {
    const after = cursor === undefined ? null : decodeSavedCursor(cursor);
    const saved = await this.prisma.savedProduct.findMany({
      where: {
        userId,
        product: {
          status: 'active',
          moderationStatus: 'live',
          title: { not: null },
          variants: { some: { deletedAt: null } },
        },
        ...(after
          ? {
              OR: [
                { createdAt: { lt: after.createdAt } },
                { createdAt: after.createdAt, productId: { lt: after.productId } },
              ],
            }
          : {}),
      },
      include: { product: { include: withChildren } },
      orderBy: [{ createdAt: 'desc' }, { productId: 'desc' }],
      take: PAGE_SIZE + 1,
    });
    const page = saved.slice(0, PAGE_SIZE);
    const [makers, images, held] = await Promise.all([
      this.profiles.publicSellers([...new Set(page.map((s) => s.product.sellerId))]),
      this.media.imagesFor(page.flatMap((s) => s.product.media.map((m) => m.mediaId))),
      heldUnits(this.prisma, variantIdsOf(page.map((s) => s.product))),
    ]);
    const items: SavedProductCard[] = [];
    for (const { product } of page) {
      const maker = makers.get(product.sellerId);
      if (!maker) continue; // the shop is no longer public
      items.push({
        ...this.card(product, images, held),
        title: product.title!,
        maker: { handle: maker.handle, businessName: maker.businessName, verified: maker.verified },
      });
    }
    const last = page[page.length - 1];
    return {
      items,
      nextCursor: saved.length > PAGE_SIZE && last ? encodeSavedCursor(last) : null,
    };
  }

  /**
   * The seller id of a product buyers can see right now, or null. Used by trust (reports) so it
   * never reads the products table itself.
   */
  async publicProductSellerId(
    productId: string,
    buyerId: string | null = null,
  ): Promise<string | null> {
    const row = await this.prisma.product.findUnique({
      where: { id: productId },
      select: {
        sellerId: true,
        status: true,
        customForId: true,
        moderationStatus: true,
        title: true,
        _count: { select: { variants: { where: { deletedAt: null } } } },
      },
    });
    if (!row || !isBuyableBy(row, buyerId) || !row.title || row._count.variants === 0) return null;
    const maker = (await this.profiles.publicSellers([row.sellerId])).get(row.sellerId);
    return maker ? row.sellerId : null;
  }

  // ───────────────────────────── Stock holds (used by orders) ─────────────────────────────

  /**
   * What the bag needs to show each line: buyer-safe product details, price and how many can be
   * bought right now (stock minus active holds). Lines whose product buyers can't see come back
   * with `public: false`.
   */
  async variantsForCart(
    variantIds: string[],
    buyerId: string | null = null,
  ): Promise<Map<string, CartVariant>> {
    if (variantIds.length === 0) return new Map();
    const variants = await this.prisma.productVariant.findMany({
      where: { id: { in: variantIds }, deletedAt: null },
      include: {
        product: {
          include: {
            media: { orderBy: { position: 'asc' }, take: 1 },
            // A festival pre-order item shows its source product's photo (prompt 27).
            preorderWindow: {
              select: {
                sourceProduct: {
                  select: {
                    moderationStatus: true,
                    media: { orderBy: { position: 'asc' }, take: 1 },
                  },
                },
              },
            },
            // A customised item shows the photo of the product it was made from.
            customisedAs: {
              select: {
                product: {
                  select: {
                    moderationStatus: true,
                    media: { orderBy: { position: 'asc' }, take: 1 },
                  },
                },
              },
            },
          },
        },
      },
    });
    const firstMedia = (v: (typeof variants)[number]) =>
      v.product.media[0] ??
      v.product.preorderWindow?.sourceProduct.media[0] ??
      v.product.customisedAs?.product.media[0];
    const sellers = await this.profiles.publicSellers([
      ...new Set(variants.map((v) => v.product.sellerId)),
    ]);
    const [held, images] = await Promise.all([
      heldUnits(
        this.prisma,
        variants.map((v) => v.id),
      ),
      this.media.imagesFor(
        variants.flatMap((v) => (firstMedia(v) ? [firstMedia(v)!.mediaId] : [])),
      ),
    ]);
    return new Map(
      variants.map((v) => {
        const p = v.product;
        const first = firstMedia(v);
        return [
          v.id,
          {
            variantId: v.id,
            productId: p.id,
            sellerId: p.sellerId,
            title: p.title ?? '',
            titleTa: p.titleTa,
            label: v.label,
            labelTa: v.labelTa,
            pricePaise: paiseToNumber(v.pricePaise),
            available: Math.max(0, v.stock - (held.get(v.id) ?? 0)),
            fulfilmentModes: p.fulfilmentModes,
            photo: (first && images.get(first.mediaId)) ?? null,
            public:
              isBuyableBy(p, buyerId) && sourceAllowed(p) && !!p.title && sellers.has(p.sellerId),
            leadTimeDays: leadDays(p),
            availableOn: ymdOrNull(p.availableOn),
          },
        ];
      }),
    );
  }

  /** The first photo of each product, for order lists. Hidden or removed products keep theirs. */
  async coverPhotos(productIds: string[]): Promise<Map<string, Image>> {
    if (productIds.length === 0) return new Map();
    const media = { orderBy: { position: 'asc' }, take: 1, select: { mediaId: true } } as const;
    const rows = await this.prisma.product.findMany({
      where: { id: { in: [...new Set(productIds)] } },
      select: {
        id: true,
        media,
        // A festival pre-order item shows its source product's photo (prompt 27).
        preorderWindow: { select: { sourceProduct: { select: { media } } } },
        customisedAs: { select: { product: { select: { media } } } },
      },
    });
    const first = rows.flatMap((r) => {
      const mediaId = (
        r.media[0] ??
        r.preorderWindow?.sourceProduct.media[0] ??
        r.customisedAs?.product.media[0]
      )?.mediaId;
      return mediaId ? [{ productId: r.id, mediaId }] : [];
    });
    const images = await this.media.imagesFor(first.map((f) => f.mediaId));
    return new Map(
      first.flatMap((f) => {
        const image = images.get(f.mediaId);
        return image ? [[f.productId, image] as const] : [];
      }),
    );
  }

  /** The seller of a variant buyers can see right now, or null (for adding to the bag). */
  async publicVariantSeller(
    variantId: string,
    buyerId: string | null = null,
  ): Promise<{ sellerId: string; productId: string; availableOn: string | null } | null> {
    const v = await this.prisma.productVariant.findFirst({
      where: { id: variantId, deletedAt: null },
      select: { productId: true, product: { select: { sellerId: true, availableOn: true } } },
    });
    if (!v) return null;
    const sellerId = await this.publicProductSellerId(v.productId, buyerId);
    return sellerId
      ? { sellerId, productId: v.productId, availableOn: ymdOrNull(v.product.availableOn) }
      : null;
  }

  /**
   * Checks stock for an order inside the caller's transaction (then call holdForOrder). Locks the variant rows FOR UPDATE
   * in id order (so two orders can never deadlock), counts active holds with the database clock,
   * and refuses with out_of_stock if any line can't be covered. Returns the locked rows'
   * purchase-time details (price read under the lock is the price charged).
   */
  async reserve(
    tx: Tx,
    input: { buyerId: string; lines: { variantId: string; quantity: number }[] },
  ): Promise<ReservedLine[]> {
    const ids = [...new Set(input.lines.map((l) => l.variantId))].sort();
    const locked = await tx.$queryRaw<
      {
        id: string;
        product_id: string;
        stock: number;
        price_paise: bigint;
        label: string | null;
        label_ta: string | null;
        deleted_at: Date | null;
      }[]
    >`
      SELECT id, product_id, stock, price_paise, label, label_ta, deleted_at
      FROM product_variants WHERE id = ANY(${ids}::uuid[]) ORDER BY id FOR UPDATE`;
    const byId = new Map(locked.map((r) => [r.id, r]));
    const products = await tx.product.findMany({
      where: { id: { in: [...new Set(locked.map((r) => r.product_id))] } },
      include: {
        preorderWindow: { select: { sourceProduct: { select: { moderationStatus: true } } } },
        customisedAs: { select: { product: { select: { moderationStatus: true } } } },
      },
    });
    const productById = new Map(products.map((p) => [p.id, p]));
    const held = await heldUnits(tx, ids);

    const short: { variantId: string; available: number }[] = [];
    const out: ReservedLine[] = [];
    for (const line of input.lines) {
      const row = byId.get(line.variantId);
      const product = row ? productById.get(row.product_id) : undefined;
      if (
        !row ||
        !product ||
        row.deleted_at ||
        !isBuyableBy(product, input.buyerId) ||
        !sourceAllowed(product) ||
        !product.title
      ) {
        throw new AppError(
          'cart_has_problems',
          'Something in your bag is no longer available.',
          HttpStatus.CONFLICT,
          {
            variantId: line.variantId,
          },
        );
      }
      const available = row.stock - (held.get(row.id) ?? 0);
      if (available < line.quantity)
        short.push({ variantId: row.id, available: Math.max(0, available) });
      out.push({
        variantId: row.id,
        productId: product.id,
        sellerId: product.sellerId,
        categoryId: product.categoryId,
        title: product.title,
        titleTa: product.titleTa,
        label: row.label,
        labelTa: row.label_ta,
        unitPricePaise: row.price_paise,
        quantity: line.quantity,
        fulfilmentModes: product.fulfilmentModes,
        leadTimeDays: leadDays(product),
        availableOn: ymdOrNull(product.availableOn),
        customisation: product.customisation as CustomisationSnapshot | null,
      });
    }
    if (short.length > 0) {
      throw new AppError(
        'out_of_stock',
        'Sorry, not enough left. Someone else got there first.',
        HttpStatus.CONFLICT,
        {
          lines: short,
        },
      );
    }
    return out;
  }

  /**
   * Writes the holds for lines checked by `reserve`, in the same transaction (the variant rows
   * are still locked, so nothing can change in between). Call after the order row exists.
   */
  async holdForOrder(
    tx: Tx,
    input: { buyerId: string; orderId: string; expiresAt: Date; lines: ReservedLine[] },
  ): Promise<void> {
    await tx.inventoryReservation.createMany({
      data: input.lines.map((l) => ({
        productId: l.productId,
        variantId: l.variantId,
        buyerId: input.buyerId,
        orderId: input.orderId,
        quantity: l.quantity,
        expiresAt: input.expiresAt,
      })),
    });
  }

  /**
   * On a verified payment: lowers stock for the order's lines inside the caller's transaction.
   * Locks the variant rows in id order. If the order's holds are still active they are used;
   * if they lapsed (late payment) the lines must be covered by stock not held by anyone else.
   * Returns false, changing nothing, when there isn't enough. Stock never goes negative.
   */
  async commitForOrder(
    tx: Tx,
    input: { orderId: string; lines: { variantId: string; quantity: number }[] },
  ): Promise<boolean> {
    const ids = [...new Set(input.lines.map((l) => l.variantId))].sort();
    const locked = await tx.$queryRaw<{ id: string; stock: number; withdrawn: boolean }[]>`
      SELECT v.id, v.stock, (v.deleted_at IS NOT NULL AND p.status::text = 'custom') AS withdrawn
      FROM product_variants v JOIN products p ON p.id = v.product_id
      WHERE v.id = ANY(${ids}::uuid[]) ORDER BY v.id FOR UPDATE OF v`;
    // A one-off piece whose request was closed before this money arrived: refund, don't make it.
    if (locked.some((r) => r.withdrawn)) return false;
    const stockOf = new Map(locked.map((r) => [r.id, r.stock]));
    const own = await tx.$queryRaw<{ variant_id: string; held: bigint }[]>`
      SELECT variant_id, SUM(quantity)::bigint AS held FROM inventory_reservations
      WHERE order_id = ${input.orderId}::uuid AND status = 'active' AND expires_at > now()
      GROUP BY variant_id`;
    const ownHeld = new Map(own.map((r) => [r.variant_id, Number(r.held)]));
    const heldByAll = await heldUnits(tx, ids);
    const need = new Map<string, number>();
    for (const l of input.lines) need.set(l.variantId, (need.get(l.variantId) ?? 0) + l.quantity);

    for (const [variantId, qty] of need) {
      const stock = stockOf.get(variantId);
      if (stock === undefined) return false;
      // Units held by OTHER orders can't be sold to this one.
      const heldByOthers = (heldByAll.get(variantId) ?? 0) - (ownHeld.get(variantId) ?? 0);
      if (stock - heldByOthers < qty) return false;
    }
    for (const [variantId, qty] of need) {
      const stockAfter = stockOf.get(variantId)! - qty;
      await tx.productVariant.update({ where: { id: variantId }, data: { stock: stockAfter } });
      await tx.stockMovement.create({
        data: { variantId, delta: -qty, stockAfter, reason: 'order_sold', actorId: null },
      });
    }
    await tx.inventoryReservation.updateMany({
      where: { orderId: input.orderId, status: { in: ['active', 'expired'] } },
      data: { status: 'committed' },
    });
    return true;
  }

  /**
   * A paid order was cancelled before handover (buyer, maker, or no reply in time): the units
   * sold to it go back on sale, inside the caller's transaction, under row locks in id order.
   * Safe to call once per order (the caller's compare-and-set on the order guarantees that).
   */
  async restockForOrder(
    tx: Tx,
    input: { orderId: string; lines: { variantId: string; quantity: number }[] },
  ): Promise<void> {
    const need = new Map<string, number>();
    for (const l of input.lines) need.set(l.variantId, (need.get(l.variantId) ?? 0) + l.quantity);
    const ids = [...need.keys()].sort();
    const locked = await tx.$queryRaw<{ id: string; stock: number }[]>`
      SELECT id, stock FROM product_variants WHERE id = ANY(${ids}::uuid[]) ORDER BY id FOR UPDATE`;
    for (const row of locked) {
      const qty = need.get(row.id)!;
      const stockAfter = row.stock + qty;
      await tx.productVariant.update({ where: { id: row.id }, data: { stock: stockAfter } });
      await tx.stockMovement.create({
        data: {
          variantId: row.id,
          delta: qty,
          stockAfter,
          reason: 'order_cancelled',
          actorId: null,
        },
      });
    }
  }

  /** Ends an order's active holds (cancelled → released, timed out → expired). */
  async releaseForOrder(tx: Tx, orderId: string, to: 'released' | 'expired'): Promise<void> {
    await tx.inventoryReservation.updateMany({
      where: { orderId, status: 'active' },
      data: { status: to },
    });
  }

  // ───────────────────────────── Internals ─────────────────────────────

  private async goLive(
    userId: string,
    productId: string,
    from: 'draft' | 'paused',
  ): Promise<SellerProduct> {
    const { shop, product } = await this.loadOwnedWithShop(userId, productId);
    if (shop.status !== 'active') {
      throw new AppError(
        'shop_not_active',
        'Your shop must be approved and open before products can go live.',
        HttpStatus.CONFLICT,
      );
    }
    if (product.status !== from) {
      throw new AppError(
        'invalid_product_status',
        `A ${product.status} product cannot be made live this way.`,
        HttpStatus.CONFLICT,
      );
    }
    // Food needs an FSSAI number in the maker's KYC (prompt 19), whatever the shop's category.
    if (product.categoryId && (await this.requiresFssai(product.categoryId))) {
      if (!(await this.kyc.hasFssai(shop.id))) {
        throw new AppError(
          'fssai_required',
          'Food can go live once your verification (with your FSSAI number) is approved. See Shop → Verification.',
          HttpStatus.UNPROCESSABLE_ENTITY,
        );
      }
    }
    const notOffered = product.fulfilmentModes.filter((m) => !shop.offeredModes.includes(m));
    if (notOffered.length > 0) {
      throw new AppError(
        'fulfilment_not_offered',
        'Turn this delivery option on for your shop first, or remove it from the product.',
        HttpStatus.UNPROCESSABLE_ENTITY,
        { notOffered },
      );
    }
    const problems = publishProblems(await this.readinessOf(this.prisma, product.id));
    if (problems.length > 0) {
      throw new AppError(
        'product_incomplete',
        'Fill in the missing details first.',
        HttpStatus.UNPROCESSABLE_ENTITY,
        { missing: problems },
      );
    }
    const firstPublish = product.publishedAt === null;
    await this.transition(product, 'active', {
      moderationStatus: moderationOnPublish(product.moderationStatus),
      ...(firstPublish ? { publishedAt: new Date() } : {}),
    });
    if (firstPublish) {
      const fresh = await this.loadOwned(userId, product.id);
      const category = fresh.categoryId
        ? await this.prisma.category.findUnique({ where: { id: fresh.categoryId } })
        : null;
      this.analytics.capture(userId, 'product_listed', {
        product_id: fresh.id,
        seller_id: fresh.sellerId,
        ...(category ? { category_slug: category.slug } : {}),
        price_paise: fromPrice(fresh.variants.map(toVariantView)),
      });
    }
    return this.getOwn(userId, product.id);
  }

  /** Conditional status change: a concurrent change (another device, an admin) wins. */
  private async transition(
    product: Product,
    to: ProductStatus,
    extra: Prisma.ProductUpdateManyMutationInput = {},
  ): Promise<void> {
    if (!canTransitionProduct(product.status, to, 'owner')) {
      throw new AppError(
        'invalid_product_status',
        `A ${product.status} product cannot be moved to ${to}.`,
        HttpStatus.CONFLICT,
      );
    }
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.product.updateMany({
        where: { id: product.id, status: product.status },
        data: { status: to, ...extra },
      });
      if (count === 0) {
        throw new AppError(
          'product_changed',
          'This product changed. Refresh and try again.',
          HttpStatus.CONFLICT,
        );
      }
      await this.outbox(tx, 'catalog.product_status_changed', product.id, {
        productId: product.id,
        sellerId: product.sellerId,
        from: product.status,
        to,
        actor: 'owner',
      });
    });
  }

  private async applyDraft(
    tx: Tx,
    userId: string,
    shop: OwnerShop,
    productId: string,
    draft: ProductDraft,
  ): Promise<void> {
    const { variants, fulfilmentModes, categoryId, madeToOrder, leadTimeDays, ...text } = draft;
    if (fulfilmentModes) {
      const notOffered = fulfilmentModes.filter((m) => !shop.offeredModes.includes(m));
      if (notOffered.length > 0) {
        throw new AppError(
          'fulfilment_not_offered',
          'Turn this delivery option on for your shop first.',
          HttpStatus.UNPROCESSABLE_ENTITY,
          { notOffered },
        );
      }
    }
    if (categoryId && (await tx.category.count({ where: { id: categoryId } })) === 0) {
      throw new AppError(
        'category_not_found',
        'Choose a category from the list.',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
    const current = await tx.product.findUniqueOrThrow({ where: { id: productId } });
    const finalMadeToOrder = madeToOrder ?? current.madeToOrder;
    // Lead time only means something for made-to-order products; turning that off clears it.
    const finalLeadTime = finalMadeToOrder
      ? leadTimeDays !== undefined
        ? leadTimeDays
        : current.leadTimeDays
      : leadTimeDays
        ? -1
        : null;
    if (finalLeadTime === -1) {
      throw new AppError(
        'lead_time_invalid',
        'Lead time is only for made-to-order products.',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }

    const data: Prisma.ProductUpdateInput = { ...text };
    if (fulfilmentModes) data.fulfilmentModes = fulfilmentModes;
    if (categoryId !== undefined) {
      data.category = categoryId ? { connect: { id: categoryId } } : { disconnect: true };
    }
    if (finalMadeToOrder !== current.madeToOrder) data.madeToOrder = finalMadeToOrder;
    if (finalLeadTime !== current.leadTimeDays) data.leadTimeDays = finalLeadTime;
    if (Object.keys(data).length > 0) await tx.product.update({ where: { id: productId }, data });
    if (variants) await this.replaceVariants(tx, userId, productId, variants);
  }

  /** Full-list variant save: update kept ones, add new ones, hide removed ones. */
  private async replaceVariants(
    tx: Tx,
    userId: string,
    productId: string,
    inputs: VariantInput[],
  ): Promise<void> {
    // Lock this product's variants so a concurrent save or checkout can't interleave.
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM product_variants
      WHERE product_id = ${productId}::uuid AND deleted_at IS NULL
      ORDER BY id FOR UPDATE`;
    const current = new Set(locked.map((r) => r.id));

    for (const input of inputs) {
      if (input.id && !current.has(input.id)) {
        throw new AppError(
          'variant_not_found',
          'One of these options no longer exists. Refresh and try again.',
          HttpStatus.UNPROCESSABLE_ENTITY,
        );
      }
    }
    const kept = new Set(inputs.flatMap((v) => (v.id ? [v.id] : [])));
    for (const id of current) {
      if (kept.has(id)) continue;
      const reserved = await this.reservedUnits(tx, id);
      if (reserved > 0) {
        throw new AppError(
          'variant_reserved',
          'Someone is buying this option right now. Try again in a few minutes.',
          HttpStatus.CONFLICT,
        );
      }
      await tx.productVariant.update({ where: { id }, data: { deletedAt: new Date() } });
    }

    for (const [position, input] of inputs.entries()) {
      const fields = {
        label: input.label ?? null,
        labelTa: input.labelTa ?? null,
        attributes: (input.attributes ?? {}) as Prisma.InputJsonValue,
        pricePaise: paiseToBigInt(input.pricePaise),
        position,
      };
      if (input.id) {
        const old = await tx.productVariant.findUniqueOrThrow({
          where: { id: input.id },
          select: { pricePaise: true },
        });
        await tx.productVariant.update({ where: { id: input.id }, data: fields });
        if (fields.pricePaise < old.pricePaise) {
          await this.outbox(tx, 'catalog.price_dropped', productId, {
            productId,
            variantId: input.id,
            oldPricePaise: paiseToNumber(old.pricePaise),
            newPricePaise: paiseToNumber(fields.pricePaise),
          });
        }
        // Only a stock the seller actually changed is written, and only from the value they saw.
        if (input.stockBefore !== undefined && input.stock !== input.stockBefore) {
          await this.setStockLocked(
            tx,
            input.id,
            input.stock,
            'seller_set',
            userId,
            input.stockBefore,
          );
        }
      } else {
        const created = await tx.productVariant.create({
          data: { ...fields, productId, stock: input.stock },
        });
        await tx.stockMovement.create({
          data: {
            variantId: created.id,
            delta: input.stock,
            stockAfter: input.stock,
            reason: 'listing_created',
            actorId: userId,
          },
        });
      }
    }
  }

  /**
   * A one-off item for an accepted quote (prompt 26): sold only to `buyerId`, one unit, at the
   * quoted price, made to order by the quoted date. Never listed and not editable in the catalog.
   */
  /**
   * Festival pre-orders (prompt 27): the hidden item a window sells. A copy of the source
   * product's title and price at opening; its stock is the slot cap, so the usual locks and
   * holds keep the cap even under a rush. Pickup only, on `availableOn`.
   */
  async createPreorderTx(
    tx: Tx,
    input: {
      sellerId: string;
      sourceProductId: string;
      sourceVariantId: string;
      slotCap: number;
      availableOn: string;
    },
  ): Promise<{ productId: string; variantId: string; pricePaise: bigint }> {
    const src = await tx.product.findFirst({
      where: {
        id: input.sourceProductId,
        sellerId: input.sellerId,
        status: 'active',
        moderationStatus: 'live',
        title: { not: null },
      },
      include: { variants: { where: { id: input.sourceVariantId, deletedAt: null } } },
    });
    const variant = src?.variants[0];
    if (!src || !variant) {
      throw new AppError(
        'product_not_found',
        'Choose one of your live products.',
        HttpStatus.NOT_FOUND,
      );
    }
    const label = [src.title, variant.label].filter(Boolean).join(' · ');
    const labelTa = src.titleTa
      ? [src.titleTa, variant.labelTa ?? variant.label].filter(Boolean).join(' · ')
      : null;
    const product = await tx.product.create({
      data: {
        sellerId: input.sellerId,
        categoryId: src.categoryId,
        title: label,
        titleTa: labelTa,
        description: src.description,
        descriptionTa: src.descriptionTa,
        status: 'preorder',
        availableOn: new Date(`${input.availableOn}T00:00:00Z`),
        moderationStatus: 'live',
        madeToOrder: false,
        fulfilmentModes: ['pickup'],
        publishedAt: new Date(),
        variants: { create: { pricePaise: variant.pricePaise, stock: input.slotCap } },
      },
      include: { variants: true },
    });
    const variantId = product.variants[0]!.id;
    await tx.stockMovement.create({
      data: {
        variantId,
        delta: input.slotCap,
        stockAfter: input.slotCap,
        reason: 'listing_created',
        actorId: null,
      },
    });
    return { productId: product.id, variantId, pricePaise: variant.pricePaise };
  }

  async createCustomTx(
    tx: Tx,
    input: {
      sellerId: string;
      buyerId: string;
      categoryId: string;
      title: string;
      pricePaise: bigint;
      leadTimeDays: number;
      fulfilmentModes: FulfilmentMode[];
      titleTa?: string | null;
      /** A customised piece: what both sides agreed, copied to the order. */
      customisation?: CustomisationSnapshot;
    },
  ): Promise<{ productId: string; variantId: string }> {
    const product = await tx.product.create({
      data: {
        sellerId: input.sellerId,
        categoryId: input.categoryId,
        title: input.title,
        titleTa: input.titleTa ?? null,
        ...(input.customisation ? { customisation: input.customisation } : {}),
        status: 'custom',
        customForId: input.buyerId,
        moderationStatus: 'live',
        madeToOrder: true,
        leadTimeDays: Math.min(MAX_LEAD_TIME_DAYS, Math.max(1, input.leadTimeDays)),
        fulfilmentModes: input.fulfilmentModes,
        publishedAt: new Date(),
        variants: {
          create: {
            pricePaise: input.pricePaise,
            stock: 1,
            ...(input.customisation ? CUSTOMISED_LABEL : {}),
          },
        },
      },
      include: { variants: true },
    });
    const variantId = product.variants[0]!.id;
    await tx.stockMovement.create({
      data: { variantId, delta: 1, stockAfter: 1, reason: 'listing_created', actorId: null },
    });
    return { productId: product.id, variantId };
  }

  /** The one option of a one-off item still on sale, or null. */
  async customVariantId(productId: string): Promise<string | null> {
    const v = await this.prisma.productVariant.findFirst({
      where: { productId, deletedAt: null, product: { status: 'custom' } },
      select: { id: true },
    });
    return v?.id ?? null;
  }

  /**
   * Takes a one-off item off sale for good (request closed, or already bought once). False when a
   * buyer is paying for it right now or has just paid, unless `bought`.
   */
  async retireCustomTx(tx: Tx, productId: string, bought = false): Promise<boolean> {
    const rows = await tx.$queryRaw<{ id: string; stock: number; deleted_at: Date | null }[]>`
      SELECT v.id, v.stock, v.deleted_at FROM product_variants v JOIN products p ON p.id = v.product_id
      WHERE v.product_id = ${productId}::uuid AND p.status::text = 'custom' FOR UPDATE OF v`;
    const onSale = rows.filter((r) => !r.deleted_at);
    const open = onSale.map((r) => r.id);
    if (open.length === 0) return true;
    if (!bought) {
      // Already sold: the order is placed and is about to be linked to its request.
      if (onSale.some((r) => r.stock < 1)) return false;
      const held = await heldUnits(tx, open);
      if (open.some((id) => (held.get(id) ?? 0) > 0)) return false;
    }
    await tx.productVariant.updateMany({
      where: { id: { in: open } },
      data: { deletedAt: new Date() },
    });
    return true;
  }

  /**
   * The one place stock changes. Row lock on the variant; compare-and-set against the stock the
   * seller last saw (so an old screen never overwrites a sale or another device's change); never
   * below the units held by active reservations (buyers mid-checkout); and an append-only
   * movement row in the same transaction.
   */
  private async setStockLocked(
    tx: Tx,
    variantId: string,
    stock: number,
    reason: StockMovementReason,
    actorId: string,
    expected: number,
  ): Promise<void> {
    const rows = await tx.$queryRaw<{ stock: number }[]>`
      SELECT stock FROM product_variants WHERE id = ${variantId}::uuid FOR UPDATE`;
    const before = rows[0]?.stock;
    if (before === undefined) {
      throw new AppError('variant_not_found', 'This option does not exist.', HttpStatus.NOT_FOUND);
    }
    if (before !== expected) {
      throw new AppError(
        'stock_changed',
        'Stock changed since you opened this. Check the new number and try again.',
        HttpStatus.CONFLICT,
        { stock: before },
      );
    }
    if (stock === before) return;
    const reserved = await this.reservedUnits(tx, variantId);
    if (stock < reserved) {
      throw new AppError(
        'stock_below_reserved',
        `${reserved} of these are in buyers' carts right now. Stock can't go below that.`,
        HttpStatus.CONFLICT,
        { reserved },
      );
    }
    await tx.productVariant.update({ where: { id: variantId }, data: { stock } });
    await tx.stockMovement.create({
      data: { variantId, delta: stock - before, stockAfter: stock, reason, actorId },
    });
    if (before === 0 && stock > 0) {
      // Wishlist alerts (prompt 25): people who saved it may hear it's back.
      const v = await tx.productVariant.findUniqueOrThrow({
        where: { id: variantId },
        select: { productId: true },
      });
      await this.outbox(tx, 'catalog.back_in_stock', v.productId, {
        productId: v.productId,
        variantId,
      });
    }
  }

  /**
   * Fresh Today (prompt 23): a posted batch sets one option's stock to the batch quantity.
   * The product must be the maker's, live and selling; stock can't go below units held in
   * buyers' checkouts. Returns the product title for the batch card.
   */
  async batchStockTx(
    tx: Tx,
    input: {
      sellerId: string;
      actorId: string;
      productId: string;
      variantId: string;
      quantity: number;
    },
  ): Promise<{ title: string }> {
    const product = await tx.product.findFirst({
      where: { id: input.productId, sellerId: input.sellerId },
      select: { title: true, status: true, moderationStatus: true },
    });
    const variant = await tx.productVariant.findFirst({
      where: { id: input.variantId, productId: input.productId, deletedAt: null },
      select: { id: true },
    });
    if (!product || !variant) {
      throw new AppError('product_not_found', 'This product does not exist.', HttpStatus.NOT_FOUND);
    }
    if (product.status !== 'active' || product.moderationStatus !== 'live' || !product.title) {
      throw new AppError(
        'product_not_live',
        'Put this product live before posting a batch of it.',
        HttpStatus.CONFLICT,
      );
    }
    const rows = await tx.$queryRaw<{ stock: number }[]>`
      SELECT stock FROM product_variants WHERE id = ${variant.id}::uuid FOR UPDATE`;
    const before = rows[0]!.stock;
    await this.setStockLocked(
      tx,
      variant.id,
      input.quantity,
      'batch_posted',
      input.actorId,
      before,
    );
    return { title: product.title };
  }

  /** Free units per option: stock minus units held in buyers' checkouts. */
  async freeStock(variantIds: string[]): Promise<Map<string, number>> {
    if (variantIds.length === 0) return new Map();
    const [variants, held] = await Promise.all([
      this.prisma.productVariant.findMany({
        where: { id: { in: variantIds } },
        select: { id: true, stock: true },
      }),
      heldUnits(this.prisma, variantIds),
    ]);
    return new Map(variants.map((v) => [v.id, Math.max(0, v.stock - (held.get(v.id) ?? 0))]));
  }

  private async reservedUnits(tx: Tx, variantId: string): Promise<number> {
    return (await heldUnits(tx, [variantId])).get(variantId) ?? 0;
  }

  private async readinessOf(db: Tx | PrismaService, productId: string) {
    const row = await db.product.findUniqueOrThrow({
      where: { id: productId },
      include: withChildren,
    });
    return readiness(row);
  }

  private async requireShop(userId: string): Promise<OwnerShop> {
    const shop = await this.profiles.ownerShop(userId);
    if (!shop) {
      throw new AppError('shop_required', 'Open your shop first.', HttpStatus.FORBIDDEN);
    }
    if (shop.status === 'suspended') {
      throw new AppError(
        'shop_suspended',
        `This shop is suspended. Contact ${APP_NAME} support.`,
        HttpStatus.CONFLICT,
      );
    }
    return shop;
  }

  private async existingDraft(
    userId: string,
    shop: OwnerShop,
    existing: Product,
  ): Promise<SellerProduct> {
    if (existing.sellerId !== shop.id) {
      throw new AppError('product_id_taken', 'Try again.', HttpStatus.CONFLICT);
    }
    return this.getOwn(userId, existing.id);
  }

  /** Loads a product and enforces ownership. Unknown ids are 404; another seller's are 403. */
  private async loadOwnedWithShop(
    userId: string,
    productId: string,
  ): Promise<{ shop: OwnerShop; product: ProductRow }> {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      include: withChildren,
    });
    // One-off items from accepted quotes aren't edited in the catalog: the price was agreed.
    // Festival pre-order items (prompt 27) are managed from their window, not the catalog.
    if (!product || product.status === 'custom' || product.status === 'preorder') {
      throw new AppError('product_not_found', 'Product not found.', HttpStatus.NOT_FOUND);
    }
    const shop = await this.profiles.ownerShop(userId);
    if (!shop || product.sellerId !== shop.id) {
      throw new AppError(
        'forbidden',
        'You can only manage your own products.',
        HttpStatus.FORBIDDEN,
      );
    }
    return { shop, product };
  }

  private async loadOwned(userId: string, productId: string): Promise<ProductRow> {
    return (await this.loadOwnedWithShop(userId, productId)).product;
  }

  private async toSellerProduct(row: ProductRow): Promise<SellerProduct> {
    const [images, customise] = await Promise.all([
      this.media.imagesFor(row.media.map((m) => m.mediaId)),
      this.prisma.productCustomise.findUnique({ where: { productId: row.id } }),
    ]);
    return {
      id: row.id,
      title: row.title,
      titleTa: row.titleTa,
      description: row.description,
      descriptionTa: row.descriptionTa,
      categoryId: row.categoryId,
      madeToOrder: row.madeToOrder,
      leadTimeDays: row.leadTimeDays,
      fulfilmentModes: row.fulfilmentModes,
      status: row.status,
      moderationStatus: row.moderationStatus,
      variants: row.variants.map(toVariantView),
      photos: row.media.flatMap((m) => images.get(m.mediaId) ?? []),
      publishProblems: publishProblems(readiness(row)),
      updatedAt: row.updatedAt.toISOString(),
      customise: customise ? toCustomiseSettings(customise) : null,
    };
  }

  /** `held`: units in other people's checkouts, for buyers. Left out on the maker's own list. */
  private card(
    row: ProductRow,
    images: Map<string, ProductCard['photo'] & object>,
    held: Map<string, number> = new Map(),
  ) {
    const variants = row.variants.map((v) => toBuyerVariantView(v, held));
    const first = row.media[0];
    return {
      id: row.id,
      titleTa: row.titleTa,
      fromPricePaise: variants.length > 0 ? fromPrice(variants) : 0,
      hasOptions: variants.length > 1,
      inStock: variants.some((v) => v.stock > 0),
      madeToOrder: row.madeToOrder,
      leadTimeDays: row.madeToOrder ? row.leadTimeDays : null,
      photo: (first && images.get(first.mediaId)) ?? null,
    };
  }

  private async outbox(
    tx: Tx,
    topic: string,
    aggregateId: string,
    payload: Prisma.InputJsonValue,
  ): Promise<void> {
    await tx.outboxEvent.create({ data: { topic, aggregateId, payload } });
  }
}

function toVariantView(v: ProductVariant) {
  const attributes = variantAttributesSchema.safeParse(v.attributes);
  return {
    id: v.id,
    label: v.label,
    labelTa: v.labelTa,
    attributes: (attributes.success ? attributes.data : {}) as VariantAttributes,
    pricePaise: paiseToNumber(v.pricePaise),
    stock: v.stock,
  };
}

/** What buyers may see: the stock less the units someone is paying for right now. */
function toBuyerVariantView(v: ProductVariant, held: Map<string, number>) {
  return { ...toVariantView(v), stock: Math.max(0, v.stock - (held.get(v.id) ?? 0)) };
}

const variantIdsOf = (rows: ProductRow[]): string[] =>
  rows.flatMap((r) => r.variants.map((v) => v.id));

/**
 * Units held right now by unpaid orders, per variant: active holds that haven't expired by the
 * DATABASE clock. The one count used by checkout, by seller stock edits and by buyers' pages.
 */
async function heldUnits(
  db: Tx | PrismaService,
  variantIds: string[],
): Promise<Map<string, number>> {
  if (variantIds.length === 0) return new Map();
  const rows = await db.$queryRaw<{ variant_id: string; held: bigint }[]>`
    SELECT variant_id, SUM(quantity)::bigint AS held FROM inventory_reservations
    WHERE variant_id = ANY(${variantIds}::uuid[]) AND status = 'active' AND expires_at > now()
    GROUP BY variant_id`;
  return new Map(rows.map((r) => [r.variant_id, Number(r.held)]));
}

export interface CartVariant {
  variantId: string;
  productId: string;
  sellerId: string;
  title: string;
  titleTa: string | null;
  label: string | null;
  labelTa: string | null;
  pricePaise: number;
  available: number;
  fulfilmentModes: FulfilmentMode[];
  photo: Image | null;
  public: boolean;
  /** Made to order: days before it can be picked up (0 when in stock). */
  leadTimeDays: number;
  /** Festival pre-order item (prompt 27): the only pickup day, YYYY-MM-DD (IST); else null. */
  availableOn: string | null;
}

export interface CustomisableProduct {
  sellerId: string;
  title: string;
  variantLabel: string | null;
  basePaise: number;
  settings: CustomiseSettings;
}

/** Shown on the bag and the order for a customised item. */
const CUSTOMISED_LABEL = { label: 'Made for you', labelTa: 'உங்களுக்காகச் செய்வது' };

function toCustomiseSettings(
  c: Prisma.ProductCustomiseGetPayload<Record<string, never>>,
): CustomiseSettings {
  return {
    enabled: c.enabled,
    description: c.description,
    options: c.options as unknown as CustomiseSettings['options'],
    text: c.text as unknown as CustomiseSettings['text'],
    photo: c.photo,
    allowNote: c.allowNote,
    feePaise: paiseToNumber(c.feePaise),
    minDays: c.minDays,
    maxDays: c.maxDays,
    restrictions: c.restrictions,
  };
}

export interface ReservedLine {
  variantId: string;
  productId: string;
  sellerId: string;
  categoryId: string | null;
  title: string;
  titleTa: string | null;
  label: string | null;
  labelTa: string | null;
  unitPricePaise: bigint;
  quantity: number;
  fulfilmentModes: FulfilmentMode[];
  leadTimeDays: number;
  availableOn: string | null;
  /** A customised piece: what was agreed; copied to the order line. */
  customisation: CustomisationSnapshot | null;
}

/** A @db.Date column as YYYY-MM-DD (Prisma gives it as UTC midnight). */
function ymdOrNull(d: Date | null): string | null {
  return d ? d.toISOString().slice(0, 10) : null;
}

function encodeSavedCursor(row: { createdAt: Date; productId: string }): string {
  return Buffer.from(`${row.createdAt.toISOString()}|${row.productId}`).toString('base64url');
}

function decodeSavedCursor(cursor: string): { createdAt: Date; productId: string } {
  const { publishedAt, id } = decodeCursor(cursor);
  return { createdAt: publishedAt, productId: id };
}

function encodeCursor(row: Product): string {
  return Buffer.from(`${row.publishedAt!.toISOString()}|${row.id}`).toString('base64url');
}

function decodeCursor(cursor: string): { publishedAt: Date; id: string } {
  const [iso, id] = Buffer.from(cursor, 'base64url').toString('utf8').split('|');
  const publishedAt = new Date(iso ?? '');
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (Number.isNaN(publishedAt.getTime()) || !id || !uuid.test(id)) {
    throw new AppError('invalid_cursor', 'This page link is not valid.', HttpStatus.BAD_REQUEST);
  }
  return { publishedAt, id };
}

function readiness(row: ProductRow) {
  return {
    photoCount: row.media.length,
    title: row.title,
    categoryId: row.categoryId,
    variants: row.variants.map(toVariantView),
    madeToOrder: row.madeToOrder,
    leadTimeDays: row.leadTimeDays,
    fulfilmentModes: row.fulfilmentModes,
  };
}

/** Days a made-to-order product needs before pickup (0 for ready stock). */
function leadDays(p: { madeToOrder: boolean; leadTimeDays: number | null }): number {
  return p.madeToOrder ? Math.max(0, p.leadTimeDays ?? 0) : 0;
}

/**
 * A pre-order or customised piece is made from a listing: while staff hold or remove that listing,
 * the piece can't be bought either. The piece keeps its own moderation status.
 */
function sourceAllowed(p: {
  preorderWindow: { sourceProduct: { moderationStatus: ModerationStatus } } | null;
  customisedAs: { product: { moderationStatus: ModerationStatus } } | null;
}): boolean {
  return [p.preorderWindow?.sourceProduct, p.customisedAs?.product].every(
    (source) => !source || source.moderationStatus === 'live',
  );
}
