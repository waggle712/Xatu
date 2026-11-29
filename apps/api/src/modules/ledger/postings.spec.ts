import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  allocationPosting,
  deductionsPosting,
  gatewayFeePosting,
  isBalanced,
  payoutPosting,
  type Posting,
  providerSettlementPosting,
  receiptPosting,
  refundPosting,
  refundReversalPosting,
  reversalPosting,
} from './postings.js';
import { netOfRefunds, pickRate, settlementLine } from './settlement-math.js';

const SELLER = 'seller_payable:00000000-0000-7000-8000-000000000001';
const paise = (max: number) => fc.bigInt({ min: 0n, max: BigInt(max) });

/** Every posting a random lifecycle of payments, placements, refunds and settlements produces. */
const lifecycle = fc.array(
  fc.record({
    amount: fc.bigInt({ min: 1n, max: 100_000_000n }),
    delivery: paise(100_000),
    commissionBps: fc.oneof(fc.constant(0), fc.integer({ min: 0, max: 3_000 })),
    placed: fc.boolean(),
    refunded: fc.boolean(),
    settled: fc.boolean(),
    fee: paise(5_000),
    feeTax: paise(1_000),
    tcsBps: fc.oneof(fc.constant(50), fc.integer({ min: 0, max: 200 })),
    tdsBps: fc.oneof(fc.constant(10), fc.integer({ min: 0, max: 200 })),
    gstBps: fc.oneof(fc.constant(1800), fc.constant(0)),
    /** Staff refunds after handover (prompt 18), capped at what was paid. */
    partials: fc.array(fc.bigInt({ min: 1n, max: 60_000_000n }), { maxLength: 3 }),
  }),
  { maxLength: 30 },
);

function postingsFor(ops: Parameters<typeof run>[0]): Posting[] {
  return run(ops);
}

function run(
  ops: {
    amount: bigint;
    delivery: bigint;
    commissionBps: number;
    placed: boolean;
    refunded: boolean;
    settled: boolean;
    fee: bigint;
    feeTax: bigint;
    tcsBps: number;
    tdsBps: number;
    gstBps: number;
    partials: bigint[];
  }[],
): Posting[] {
  const out: (Posting | null)[] = [];
  ops.forEach((op, i) => {
    const total = op.amount + op.delivery;
    const id = String(i);
    out.push(receiptPosting({ paymentId: id, amountPaise: total }));
    if (op.fee > 0n)
      out.push(
        gatewayFeePosting({ entityId: id, feePaise: op.fee + op.feeTax, taxPaise: op.feeTax }),
      );
    if (op.placed) {
      out.push(allocationPosting({ orderId: id, sellerAccount: SELLER, totalPaise: total }));
      if (op.refunded) {
        out.push(reversalPosting({ orderId: id, sellerAccount: SELLER, totalPaise: total }));
        out.push(refundPosting({ refundId: id, amountPaise: total }));
      } else {
        // Handed over: staff may refund part of it before it settles.
        let refunded = 0n;
        op.partials.forEach((p, k) => {
          const amount = refunded + p > total ? total - refunded : p;
          if (amount <= 0n) return;
          refunded += amount;
          const refundId = `${id}-staff-${k}`;
          out.push(refundReversalPosting({ refundId, sellerAccount: SELLER, amountPaise: amount }));
          out.push(refundPosting({ refundId, amountPaise: amount }));
        });
        if (!op.settled || refunded === total) return;
        const commission = (op.amount * BigInt(op.commissionBps) + 5_000n) / 10_000n;
        const net = netOfRefunds({
          itemsPaise: op.amount,
          deliveryPaise: op.delivery,
          commissionPaise: commission,
          refundedPaise: refunded,
        });
        let line;
        try {
          line = settlementLine({
            ...net,
            rates: { tcsBps: op.tcsBps, tdsBps: op.tdsBps, commissionGstBps: op.gstBps },
          });
        } catch {
          return; // a negative payout is refused and flagged in production; never posted
        }
        out.push(deductionsPosting({ orderId: id, sellerAccount: SELLER, line }));
        out.push(payoutPosting({ batchId: id, sellerAccount: SELLER, netPaise: line.netPaise }));
      }
    } else if (op.refunded) {
      out.push(refundPosting({ refundId: id, amountPaise: total }));
    }
    if (op.settled)
      out.push(
        providerSettlementPosting({
          entityId: id,
          amountPaise: total - op.fee - op.feeTax > 0n ? total - op.fee - op.feeTax : 0n,
        }),
      );
  });
  return out.filter((p): p is Posting => p !== null);
}

describe('ledger postings (property tests)', () => {
  it('any sequence of payments, refunds and settlements keeps every transaction balanced', () => {
    fc.assert(
      fc.property(lifecycle, (ops) => {
        for (const p of postingsFor(ops)) {
          expect(isBalanced(p), p.idempotencyKey).toBe(true);
          expect(p.entries.length).toBeGreaterThanOrEqual(2);
          for (const e of p.entries) expect(e.amountPaise > 0n).toBe(true); // no zero or negative legs
        }
      }),
      { numRuns: 500 },
    );
  }, 30_000); // CPU-bound property test: room for a busy CI machine

  it("a seller's payable account ends at zero once every placed order is refunded or settled and paid", () => {
    fc.assert(
      fc.property(lifecycle, (ops) => {
        const all = postingsFor(ops.map((o) => ({ ...o, placed: true, settled: !o.refunded })));
        let balance = 0n; // credit-positive (liability)
        for (const p of all) {
          for (const e of p.entries) {
            if (e.account !== SELLER) continue;
            balance += e.direction === 'credit' ? e.amountPaise : -e.amountPaise;
          }
        }
        expect(balance).toBe(0n);
      }),
      { numRuns: 300 },
    );
  }, 30_000); // CPU-bound property test: room for a busy CI machine

  it("an order's reversals (cancel and staff refunds) never exceed what the seller was owed", () => {
    fc.assert(
      fc.property(lifecycle, (ops) => {
        const owed = new Map<string, bigint>();
        const reversed = new Map<string, bigint>();
        for (const p of postingsFor(ops)) {
          const order = p.referenceId.split('-staff-')[0]!;
          for (const e of p.entries) {
            if (e.account !== SELLER) continue;
            if (p.kind === 'seller_payable' && e.direction === 'credit')
              owed.set(order, (owed.get(order) ?? 0n) + e.amountPaise);
            if (
              (p.kind === 'seller_payable_reversal' || p.kind === 'seller_payable_refund') &&
              e.direction === 'debit'
            )
              reversed.set(order, (reversed.get(order) ?? 0n) + e.amountPaise);
          }
        }
        for (const [order, r] of reversed) expect(r).toBeLessThanOrEqual(owed.get(order) ?? 0n);
      }),
      { numRuns: 300 },
    );
  }, 30_000);

  it('idempotency keys are unique per thing posted', () => {
    const p = postingsFor([
      {
        amount: 45_000n,
        delivery: 4_000n,
        commissionBps: 500,
        placed: true,
        refunded: false,
        settled: true,
        fee: 1_000n,
        feeTax: 180n,
        tcsBps: 50,
        tdsBps: 10,
        gstBps: 1800,
        // Two staff refunds: each has its own reversal key, never the whole-order one.
        partials: [5_000n, 2_000n],
      },
    ]);
    const keys = p.map((x) => x.idempotencyKey);
    expect(keys.filter((k) => k.startsWith('refund_reversal:'))).toHaveLength(2);
    expect(keys.some((k) => k.startsWith('allocation_reversal:'))).toBe(false);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('skips a transaction whose legs are all zero (0% commission and tiny amounts)', () => {
    const line = settlementLine({
      itemsPaise: 1n,
      deliveryPaise: 0n,
      commissionPaise: 0n,
      rates: { tcsBps: 50, tdsBps: 10, commissionGstBps: 1800 },
    });
    expect(line).toMatchObject({
      tcsPaise: 0n,
      tdsPaise: 0n,
      commissionGstPaise: 0n,
      netPaise: 1n,
    });
    expect(deductionsPosting({ orderId: 'x', sellerAccount: SELLER, line })).toBeNull();
    expect(gatewayFeePosting({ entityId: 'x', feePaise: 0n, taxPaise: 0n })).toBeNull();
  });
});

describe('settlement math', () => {
  it('rounds each deduction half up per order, from the item value incl. GST (not the delivery fee)', () => {
    const line = settlementLine({
      itemsPaise: 45_100n,
      deliveryPaise: 4_000n,
      commissionPaise: 2_255n,
      rates: { tcsBps: 50, tdsBps: 10, commissionGstBps: 1800 },
    });
    // TCS 0.5% of 451.00 = 2.255 → 2.26; TDS 0.1% = 0.451 → 0.45; GST 18% of 22.55 = 4.059 → 4.06
    expect(line).toEqual({
      grossPaise: 49_100n,
      commissionPaise: 2_255n,
      commissionGstPaise: 406n,
      tcsPaise: 226n,
      tdsPaise: 45n,
      netPaise: 49_100n - 2_255n - 406n - 226n - 45n,
    });
  });

  it('reads rates from dated config: the rate in force on the date, latest start wins', () => {
    const rates = [
      {
        key: 'tcs',
        rateBps: 100,
        validFrom: new Date('2024-01-01'),
        validTo: new Date('2024-07-10'),
      },
      { key: 'tcs', rateBps: 50, validFrom: new Date('2024-07-10'), validTo: null },
      { key: 'tds', rateBps: 10, validFrom: new Date('2024-10-01'), validTo: null },
    ];
    expect(pickRate(rates, 'tcs', new Date('2024-03-01'))).toBe(100);
    expect(pickRate(rates, 'tcs', new Date('2026-11-12'))).toBe(50);
    expect(() => pickRate(rates, 'tds', new Date('2024-09-01'))).toThrow(/No tds rate/);
  });

  it('settles what is left after staff refunds: items first, then delivery; commission in step', () => {
    expect(
      netOfRefunds({
        itemsPaise: 80_000n,
        deliveryPaise: 10_000n,
        commissionPaise: 4_000n,
        refundedPaise: 50_000n,
      }),
    ).toEqual({ itemsPaise: 30_000n, deliveryPaise: 10_000n, commissionPaise: 1_500n });
    // More than the items: the rest comes off the delivery fee.
    expect(
      netOfRefunds({
        itemsPaise: 80_000n,
        deliveryPaise: 10_000n,
        commissionPaise: 4_000n,
        refundedPaise: 85_000n,
      }),
    ).toEqual({ itemsPaise: 0n, deliveryPaise: 5_000n, commissionPaise: 0n });
    // Nothing refunded: unchanged. Everything: nothing left.
    expect(
      netOfRefunds({
        itemsPaise: 45_100n,
        deliveryPaise: 0n,
        commissionPaise: 2_255n,
        refundedPaise: 0n,
      }),
    ).toEqual({ itemsPaise: 45_100n, deliveryPaise: 0n, commissionPaise: 2_255n });
    expect(
      netOfRefunds({
        itemsPaise: 45_100n,
        deliveryPaise: 900n,
        commissionPaise: 2_255n,
        refundedPaise: 46_000n,
      }),
    ).toEqual({ itemsPaise: 0n, deliveryPaise: 0n, commissionPaise: 0n });
    expect(() =>
      netOfRefunds({
        itemsPaise: 100n,
        deliveryPaise: 0n,
        commissionPaise: 0n,
        refundedPaise: 101n,
      }),
    ).toThrow(/exceed/);
  });

  it('net parts always add up to total minus refunds', () => {
    fc.assert(
      fc.property(
        paise(10_000_000),
        paise(100_000),
        fc.integer({ min: 0, max: 3_000 }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (items, delivery, cBps, f) => {
          const total = items + delivery;
          const refunded = BigInt(Math.floor(Number(total) * f));
          const commission = (items * BigInt(cBps) + 5_000n) / 10_000n;
          const n = netOfRefunds({
            itemsPaise: items,
            deliveryPaise: delivery,
            commissionPaise: commission,
            refundedPaise: refunded,
          });
          expect(n.itemsPaise + n.deliveryPaise).toBe(total - refunded);
          expect(n.commissionPaise).toBeLessThanOrEqual(commission);
          expect(n.itemsPaise >= 0n && n.deliveryPaise >= 0n && n.commissionPaise >= 0n).toBe(true);
        },
      ),
      { numRuns: 500 },
    );
  });

  it('never makes a negative payout', () => {
    expect(() =>
      settlementLine({
        itemsPaise: 100n,
        deliveryPaise: 0n,
        commissionPaise: 200n,
        rates: { tcsBps: 0, tdsBps: 0, commissionGstBps: 0 },
      }),
    ).toThrow(/negative/);
  });
});
