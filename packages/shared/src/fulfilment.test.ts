import { describe, expect, it } from 'vitest';
import {
  maskContacts,
  pickupSlots,
  renderNotification,
  respondBy,
  NOTIFICATION_TEMPLATES,
} from './fulfilment.ts';

// IST = UTC+5:30. 2026-11-12 is a Thursday.
const ist = (s: string) => new Date(`${s}+05:30`);

describe('pickup slots (1 hour, from opening hours, next 3 open days within 14, IST)', () => {
  const hours = {
    thu: [{ open: '09:00', close: '12:00' }],
    fri: [{ open: '16:00', close: '18:00' }],
  };

  it('offers whole-hour slots at least 2 hours ahead, inside opening hours', () => {
    const slots = pickupSlots({ hours, now: ist('2026-11-12T08:30:00'), leadTimeDays: 0 });
    expect(slots.map((s) => s.start.toISOString())).toEqual([
      ist('2026-11-12T11:00:00').toISOString(), // 09:00 and 10:00 are too soon
      ist('2026-11-13T16:00:00').toISOString(),
      ist('2026-11-13T17:00:00').toISOString(),
      // The third open day is next Thursday.
      ist('2026-11-19T09:00:00').toISOString(),
      ist('2026-11-19T10:00:00').toISOString(),
      ist('2026-11-19T11:00:00').toISOString(),
    ]);
    expect(slots[0]!.end.getTime() - slots[0]!.start.getTime()).toBe(60 * 60_000);
  });

  it('a shop open one day a week still gets slots: the next 3 open days', () => {
    const mondays = { mon: [{ open: '09:00', close: '11:00' }] };
    // Thursday night: Friday to Sunday are closed.
    const slots = pickupSlots({ hours: mondays, now: ist('2026-11-12T23:05:00'), leadTimeDays: 0 });
    expect(slots.map((s) => s.start.toISOString())).toEqual([
      ist('2026-11-16T09:00:00').toISOString(),
      ist('2026-11-16T10:00:00').toISOString(),
      ist('2026-11-23T09:00:00').toISOString(),
      ist('2026-11-23T10:00:00').toISOString(),
    ]);
  });

  it('a day whose slots are all too soon does not count as an open day', () => {
    const slots = pickupSlots({ hours, now: ist('2026-11-12T10:30:00'), leadTimeDays: 0 });
    expect([...new Set(slots.map((s) => s.start.toISOString().slice(0, 10)))]).toEqual([
      '2026-11-13',
      '2026-11-19',
      '2026-11-20',
    ]);
  });

  it('starts after a made-to-order lead time', () => {
    const slots = pickupSlots({ hours, now: ist('2026-11-12T08:30:00'), leadTimeDays: 1 });
    expect(slots[0]!.start.toISOString()).toBe(ist('2026-11-13T16:00:00').toISOString());
  });

  it('uses the India day even near midnight UTC/IST boundaries', () => {
    // 23:30 IST Thursday = 18:00 UTC Thursday; tomorrow (Friday) in IST is what counts.
    const slots = pickupSlots({ hours, now: ist('2026-11-12T23:30:00'), leadTimeDays: 0 });
    expect(slots[0]!.start.toISOString()).toBe(ist('2026-11-13T16:00:00').toISOString());
  });

  it('no hours, no slots', () => {
    expect(pickupSlots({ hours: {}, now: ist('2026-11-12T08:30:00'), leadTimeDays: 0 })).toEqual(
      [],
    );
  });
});

describe('seller reply deadline ("end of day")', () => {
  it('21:00 IST the same day; orders after 18:00 get until 21:00 the next day', () => {
    expect(respondBy(ist('2026-11-12T10:00:00')).toISOString()).toBe(
      ist('2026-11-12T21:00:00').toISOString(),
    );
    expect(respondBy(ist('2026-11-12T17:59:00')).toISOString()).toBe(
      ist('2026-11-12T21:00:00').toISOString(),
    );
    expect(respondBy(ist('2026-11-12T18:00:00')).toISOString()).toBe(
      ist('2026-11-13T21:00:00').toISOString(),
    );
    expect(respondBy(ist('2026-11-12T23:50:00')).toISOString()).toBe(
      ist('2026-11-13T21:00:00').toISOString(),
    );
  });
});

describe('chat masking', () => {
  it('masks phone numbers in any common shape, UPI ids, emails and WhatsApp links', () => {
    for (const text of [
      'call me 9876543210',
      'call +91 98765 43210',
      'ph: 098765-43210',
      'my no 98765.43210 thanks',
      '+919876543210',
      'pay to 9876543210@ybl',
      'upi lakshmi.k@okicici',
      'mail me at lakshmi@example.com',
      'whatsapp wa.me/919876543210',
      'call 9 8 4 4 1 2 3 4 5 6',
      'pay to name@okaxis',
      'wa.me/919844123456',
      '௯௮௪௪௧௨௩௪௫௬',
      'call 98441  23456',
      'call 9844abc123456',
    ]) {
      const masked = maskContacts(text);
      expect(masked, text).not.toMatch(/\d{5}/);
      expect(masked, text).not.toMatch(/@[a-z]/i);
      expect(masked, text).not.toMatch(/[௦-௯]{5}/);
      expect(masked, text).toContain('•••');
    }
  });

  it('leaves prices, pincodes, order codes, quantities and times alone', () => {
    for (const text of [
      'Total ₹1,200 for 2 sets',
      'I am near 620003',
      'Order XT-ABC234 is ready',
      'Come at 4:30 pm, 3 pieces',
      'price 450 or 1200?',
    ]) {
      expect(maskContacts(text), text).toBe(text);
    }
  });
});

describe('chat link masking', () => {
  it('masks payment and web links but not the app own domain', () => {
    for (const text of [
      'pay at rzp.io/l/abc123',
      'pay paytm.me/abc now',
      'see https://pay.example.com/x please',
      'upi://pay?pa=x@y&am=100',
      'open http://evil.test',
      'visit www.example.com',
      'try shop.example.in/pay/1',
    ]) {
      const masked = maskContacts(text);
      expect(masked, text).toContain('•••');
      expect(masked, text).not.toMatch(/rzp|paytm|example|evil|upi:|pa=/i);
    }
  });

  it('keeps links to varorapp.com and ordinary text', () => {
    for (const text of [
      'see https://varorapp.com/shops/abc',
      'see https://www.varorapp.com/p/1.',
      'varorapp.com/shops/abc',
      'Total ₹1,250',
      'need 2 kg',
      'ok.thanks see you',
      'and/or 1.5/2 kg',
    ]) {
      expect(maskContacts(text), text).toBe(text);
    }
  });
});

describe('chat masking: residual cases', () => {
  it('masks a link that only starts with the own domain', () => {
    for (const text of [
      'https://varorapp.com/,https://evil.com/pay',
      'https://varorapp.com/x,evil.com',
      'https://varorapp.com/x"https://evil.com"',
      'https://varorapp.com/?r=evil.example',
    ]) {
      const masked = maskContacts(text);
      expect(masked, text).not.toMatch(/evil/);
      expect(masked, text).toContain('•••');
    }
  });

  it('does not mistake lists and sizes for phone numbers', () => {
    for (const text of [
      '1. 250 2. 300 3. 450',
      '1. 250\n2. 300\n3. 450',
      '2\n\n1250\n\n620001',
      'sizes 32  34  36  38  40',
    ]) {
      expect(maskContacts(text), text).toBe(text);
    }
  });

  it('still masks spaced and tabbed numbers', () => {
    for (const text of ['98441  23456', '98441\t23456', '+91  98441  23456']) {
      expect(maskContacts(text), text).not.toMatch(/\d{4}/);
    }
  });
});

describe('notification templates', () => {
  it('every template exists in Tamil and English with the same placeholders', () => {
    for (const [key, t] of Object.entries(NOTIFICATION_TEMPLATES)) {
      const ph = (s: string) => [...s.matchAll(/{(\w+)}/g)].map((m) => m[1]).sort();
      expect(ph(t.ta.title).concat(ph(t.ta.body)), key).toEqual(
        ph(t.en.title).concat(ph(t.en.body)),
      );
    }
  });

  it('renders with params and never leaves a placeholder behind', () => {
    const r = renderNotification('order_new_for_seller', 'en', {
      code: 'XT-ABC234',
      total: '₹450',
      time: 'Fri, 9:00 pm',
    });
    expect(r.title).toBe('New order XT-ABC234');
    expect(r.body).toContain('₹450');
    expect(() => renderNotification('order_new_for_seller', 'ta', { code: 'XT-1' })).toThrow(
      /total/,
    );
  });
});

describe('shop chat notification', () => {
  it('renders in Tamil without placeholders or message content', () => {
    const r = renderNotification('shop_chat_message', 'ta', { shop: 'X' });
    expect(`${r.title} ${r.body}`).not.toContain('{');
    expect(`${r.title} ${r.body}`).toContain('X');
  });

  it('has a seller-facing template that does not name the shop', () => {
    const r = renderNotification('shop_chat_message_seller', 'en', {});
    expect(r.title).toBe('A buyer sent you a message');
  });
});
