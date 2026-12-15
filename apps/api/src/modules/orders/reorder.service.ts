import { HttpStatus, Injectable } from '@nestjs/common';
import type { OrderAgainItem, ReorderChange, ReorderResult } from '@xatu/shared';
import { AppError } from '../../common/errors.js';
import { paiseToNumber } from '../../common/money.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { CartService } from './cart.service.js';

/** How many past orders the "Order again" row shows. */
const ORDER_AGAIN_LIMIT = 3;

/**
 * Order again (prompt 24): one tap puts a past order back in the bag at TODAY's prices, and says
 * what changed. The bag and checkout then work as always (prices are re-checked at checkout).
 */
@Injectable()
export class ReorderService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cart: CartService,
    private readonly catalog: CatalogService,
  ) {}

  /** The buyer's latest completed orders, one per maker, newest first. */
  async orderAgain(userId: string): Promise<OrderAgainItem[]> {
    const orders = await this.prisma.order.findMany({
      where: { buyerId: userId, status: 'completed' },
      orderBy: { completedAt: 'desc' },
      take: 20,
      select: {
        id: true,
        code: true,
        sellerId: true,
        sellerSnapshot: true,
        totalPaise: true,
        completedAt: true,
        items: { select: { variantId: true, titleSnapshot: true, quantity: true } },
      },
    });
    const seen = new Set<string>();
    const picked = orders
      .filter((o) => !seen.has(o.sellerId) && seen.add(o.sellerId))
      .slice(0, ORDER_AGAIN_LIMIT);
    const variants = await this.catalog.variantsForCart(
      picked.flatMap((o) => o.items.map((i) => i.variantId)),
    );
    return (
      picked
        // Only orders with at least one thing still for sale are worth a tap.
        .filter((o) => o.items.some((i) => variants.get(i.variantId)?.public))
        .map((o) => {
          const snap = o.sellerSnapshot as { businessName: string; handle?: string };
          const first = o.items.map((i) => variants.get(i.variantId)).find((v) => v?.photo);
          return {
            orderId: o.id,
            code: o.code,
            shop: { handle: snap.handle ?? '', businessName: snap.businessName },
            summary: o.items.map((i) => `${i.titleSnapshot} × ${i.quantity}`).join(', '),
            photo: first?.photo ?? null,
            totalPaise: paiseToNumber(o.totalPaise),
            completedAt: o.completedAt!.toISOString(),
          };
        })
    );
  }

  async reorder(userId: string, orderId: string): Promise<ReorderResult> {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, buyerId: userId },
      select: {
        items: {
          select: { variantId: true, titleSnapshot: true, unitPricePaise: true, quantity: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!order) throw new AppError('order_not_found', 'Order not found.', HttpStatus.NOT_FOUND);

    const variants = await this.catalog.variantsForCart(
      order.items.map((i) => i.variantId),
      userId,
    );
    const changes: ReorderChange[] = [];
    // A fresh bag: the past order replaces whatever was in it.
    await this.cart.clear(userId);
    for (const item of order.items) {
      const v = variants.get(item.variantId);
      const old = paiseToNumber(item.unitPricePaise);
      const base = {
        variantId: item.variantId,
        title: item.titleSnapshot,
        oldUnitPricePaise: old,
        requested: item.quantity,
      };
      if (!v || !v.public || v.available === 0) {
        changes.push({
          ...base,
          newUnitPricePaise: v?.public ? v.pricePaise : null,
          available: v?.public ? 0 : null,
          kind: 'unavailable',
        });
        continue;
      }
      try {
        await this.cart.setItem(userId, item.variantId, item.quantity, true);
      } catch (err) {
        if (err instanceof AppError) {
          changes.push({ ...base, newUnitPricePaise: null, available: null, kind: 'unavailable' });
          continue;
        }
        throw err;
      }
      if (v.available < item.quantity) {
        changes.push({
          ...base,
          newUnitPricePaise: v.pricePaise,
          available: v.available,
          kind: 'not_enough_stock',
        });
      } else if (v.pricePaise !== old) {
        changes.push({
          ...base,
          newUnitPricePaise: v.pricePaise,
          available: v.available,
          kind: v.pricePaise > old ? 'price_up' : 'price_down',
        });
      }
    }
    return { cart: await this.cart.get(userId), changes };
  }
}
