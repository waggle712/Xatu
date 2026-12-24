# Customise this product: design

Decided by the owner on 23 December 2026: **the maker approves first (price and days), then the
buyer pays.** Nobody pays for something the maker can't make, so a "no" never needs a refund.

## Flow

1. The maker turns customising on for a product: options (colour, size, material, other), a text
   (name engraving), a reference photo, an instructions box, a fee, minimum and maximum days, and
   any limits. Off by default. Every number is per product.
2. The buyer opens the product, taps **Customise this product**, picks, writes, adds a photo, sees
   the estimated price and days, checks a summary and sends it. The server works the estimate out
   again; if the maker changed a price meanwhile, the buyer is shown the new one and sends again.
3. The maker approves, offers another price or number of days, asks a question, or says no with a
   reason. The buyer can answer, ask for a change, or cancel.
4. The buyer accepts the offer. A one-off item at the agreed total goes in the bag and the normal,
   already tested checkout and payment take over. Server prices only.
5. Once paid, the order is accepted by itself: the maker already said yes. From then on it is a
   normal order (making, ready, handed over). The app says before paying that a paid custom order
   can't be cancelled by the buyer.

## States

`requested` ⇄ `question` → `offered` → `accepted` → `ordered`; or `declined`, `cancelled`,
`expired`. Each wait is 48 hours. An accepted, unpaid request expires only when no payment is in
progress for it.

## What is kept

- The request copies the words and prices of every choice, so later listing edits change nothing.
- The agreed details, price and days are copied to the one-off item, then to `order_items`. The
  database refuses to change them after that (clearing for account deletion is allowed).

## Approaches considered

- **Maker approves, then pay** (chosen).
- Pay first, maker accepts after: fewer steps, but every "no" is a refund.
- Extend "Request a Custom": that is one request to many nearby makers with quotes; this is one
  product and its maker. They share the one-off item, the bag, checkout and photos.

## Limits

5 open requests a buyer, 1 to 20 pieces, ₹1,00,000 a request, 5 options of 12 choices. Phone
numbers and links are refused in the engraving text and hidden in messages. A kill switch
(`custom_products`) stops new requests at once.
