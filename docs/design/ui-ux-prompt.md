# Varor: full UI/UX prompt (all screens, A to Z)

Copy everything below the line into your UI/UX tool. Attach the **Varor Brand Guidelines PDF** with it.

---

Design the complete UI/UX for **Varor**: a mobile shopping app where small home makers in Trichy, Tamil Nadu sell to buyers nearby. The makers are home bakers, terracotta potters, jewellery makers, henna artists and plant nurseries. There is also a web admin console for the Varor team. Produce every screen listed below, with all of its states, as one consistent design system.

## Brand and visual style

- **Follow the attached Varor Brand Guidelines PDF exactly:** logo, colours, typography, iconography, imagery and tone of voice. Turn them into design tokens: colour roles (surface, raised surface, ink, muted ink, line, brand, accent, success, warning, critical), type scale, spacing (4-point grid, 16 px screen margin), corner radius and elevation.
- **Feel:** warm, handmade, local and trustworthy. Real photos of makers and their products, not stock or illustrations. Calm layouts with one clear main action per screen.
- **Light and dark mode** for every screen, both from the same tokens.

## Who uses it

- **Buyers:** people in Trichy who prefer Tamil, often on budget Android phones (360 × 800, sometimes slow networks), paying by UPI.
- **Makers (sellers):** often first-time online sellers who are busy with their hands. Every task must be doable in very few taps, one-handed, with big targets.
- **Varor staff:** support, ops, finance and admin roles, on a desktop web console.

## Must-follow rules (every screen)

1. **Two languages:** Tamil and English, switchable. Design every screen in both. Tamil text runs 30–60% longer, so nothing may be cut off. Use a Tamil-capable display font for headings.
2. **Five states for every screen:** loading (skeletons, not spinners), empty (friendly message plus a next step), error (plain message plus "Try again"), offline (a banner; show saved content), and the normal state. Add a success toast or confirmation wherever an action completes.
3. **Accessibility:**
   - touch targets of at least 48 × 48 dp;
   - text contrast WCAG AA or better;
   - must still work at 200% text size (wrap, never truncate key info);
   - every icon button has a label;
   - status never shown by colour alone.
4. **Money:** always in Indian rupees (₹450, ₹1,250.50), with "Prices include GST" where totals appear. Times in India time ("Tomorrow, 4–5 pm").
5. **Trust and honesty:** after payment the label is "Paid". Never say "money held safely" or promise payment protection; that isn't confirmed yet. Show a "Verified maker" badge only for verified makers.
6. **Privacy:**
   - a maker's exact pickup address is shown only after they accept an order;
   - buyers see makers' areas, never exact map pins;
   - chat hides phone numbers and UPI ids (show a small note about this);
   - reviews show buyers' first names only.
7. **Mobile frames:** 390 × 844 (iPhone) plus 360 × 800 (Android) for key screens. **Admin frames:** 1440 × 900 desktop, plus a 1024 width check.
8. **Navigation:** a bottom tab bar with Home, Discover, a centre "+" (Create: post a product or a fresh batch; for buyers, "Open your shop"), Orders and Profile. Maker tools are reached from Profile → My shop and from the "+".

## Screens to design

### A. Start and sign-in

1. **Splash:** logo on the brand background.
2. **Welcome:**
   - a short trust line;
   - three trust points (makers checked by the team, pay safely by UPI in the app, reviews only from real buyers);
   - Tamil / English choice;
   - "Continue with phone number";
   - "Are you a maker? Open your shop".
3. **Phone number:** +91 field with a 10-digit check, a "Send code" button and a consent note linking Terms and Privacy.
4. **OTP code:** 6 boxes, autofill from SMS, a resend timer, "Change number", and states for a wrong code and too many tries.
5. **Consent:** terms and privacy (required), marketing notifications, WhatsApp messages and location (each optional, with a one-line reason). Shown once after first sign-in.
6. **Location permission:** why we ask ("to show makers near you"). Fallback: show makers around Trichy.

### B. Buyer: discover

7. **Home:**
   - header with logo, map toggle and bag icon (with count);
   - "Near me" plus category chips (Cakes and bakes, Terracotta, Jewellery, Henna, Plants);
   - festival banner (during campaigns);
   - **Fresh Today** rail: today's batches within 5 km, live "12 of 20 left", ready time;
   - **Order again** row;
   - "Makers near you" avatars;
   - feed of product cards (photo, title, price, maker, distance, save heart).
8. **Map view:** maker area pins (approximate), a list/map toggle, and a bottom card for the selected maker.
9. **Search:**
   - Tamil/English search ("murukku" also finds முறுக்கு);
   - recent searches;
   - "Also searched" hint;
   - results grid;
   - no results state.
10. **Category results:** a grid with filters (distance, price, pickup / delivery, made to order).
11. **Product page:**
    - photo carousel;
    - title in Tamil/English;
    - price;
    - option picker (size, flavour, weight);
    - stock ("5 left" / sold out);
    - made-to-order "Ready in 2 days";
    - how you can get it (pickup / local delivery with fee);
    - the maker card with the verified badge;
    - about this product;
    - save, share and report;
    - sticky "Add to bag".
12. **Maker shop page:**
    - cover photo;
    - avatar and Verified badge;
    - follow, share and report;
    - stats (products, followers, completed orders, rating);
    - story, area, opening hours, pickup / delivery;
    - tabs: Shop (product grid) and Reviews (rating summary plus list with photos and maker replies);
    - paused-shop notice.
13. **Saved** (wishlist) and **Following** lists.
14. **Report:** reasons list, an optional details box (with a "don't share phone numbers" hint), then a thank-you screen.
15. **Festival calendar:** upcoming festivals (Pongal, Karthigai Deepam, Deepavali, Navaratri), each opening a **campaign page** with pre-order products, slot caps and the fulfilment date.
16. **Request a Custom:**
    - form: describe in text or record a Tamil voice note up to 60 s, reference photo, budget range, needed-by date, category;
    - **My requests:** status, 48-hour expiry countdown;
    - **Quotes list:** up to 5 makers' price, date and note;
    - accept a quote, which then continues to checkout.
17. **Gift in Trichy:**
    - pick a product;
    - record a voice note up to 30 s or write a card;
    - recipient name and phone;
    - review and pay;
    - gift status (sent, recipient chose a slot, delivered).
    - Never show the recipient's address to the sender.
18. **Order Together:**
    - start a group order from a maker (close time, pickup point);
    - share the link;
    - join screen;
    - group bag (each member's items);
    - pay my share;
    - group status (who has paid; unpaid members drop at close).

### C. Buyer: bag, checkout, payment

19. **Bag:**
    - lines with quantity steppers;
    - item problems ("Only 2 left", "No longer available");
    - one maker per bag, with a "Start a new bag?" dialog;
    - subtotal;
    - "Check out".
20. **Checkout:**
    - how you'll get it (pickup / local delivery with fee);
    - **pickup time slots** grouped by day (Today, Tomorrow, Mon 16 Nov) as 1-hour chips;
    - delivery address choice plus "Add address";
    - totals;
    - "We'll keep these items for 15 minutes while you pay";
    - "Place order".
21. **New address:** name, mobile, house and street, area, landmark, city, pincode.
22. **Payment:** the Razorpay sheet is external. Design the states around it: "Pay ₹900" (UPI first), "Confirming payment…", slow bank confirmation, payment failed or cancelled with retry.
23. **Order placed:** "Waiting for Meena to accept by 9:00 pm today".

### D. Buyer: orders

24. **Orders list:** cards with maker, code, items, total and status pill. "Order again" buttons.
25. **Order detail / tracking:**
    - **pickup code card**: 6 large digits, "Show this when you collect; never share before you have the item";
    - pickup slot and place card with Directions (place shown after acceptance);
    - **progress timeline**: Paid → Accepted → Being made → Ready to collect / On its way → Collected, plus Cancelled or Refunded / Partly refunded;
    - "Message the maker";
    - cancel (only before the maker accepts);
    - refund status card ("₹500 refunded");
    - "Pickup time passed: agree a new time in chat" note;
    - items and totals.
26. **Order chat:** message bubbles, a masking note, a closed-chat state.
27. **Write a review:** per item: 1–5 stars, text, up to 3 photos. Thank-you state.
28. **Open a dispute** (within 48 hours of collection):
    - reason, description, up to 5 evidence photos;
    - **dispute status**: waiting for the maker → under review → decision (refund ₹X or no refund).
29. **Pre-order detail:** a festival order with its scheduled date.
30. **Notifications inbox:** grouped by day, unread state, tap opens the order. "Notifications are off" card with "Turn on".

### E. Account and legal

31. **Profile:**
    - phone;
    - Notifications (with count), Saved, Following;
    - My shop / Open your shop;
    - language;
    - privacy and consent;
    - help;
    - sign out.
32. **Privacy and consent settings:** toggles for marketing notifications, WhatsApp and location; "Download my data"; "Delete my account".
33. **Delete account flow:**
    - what gets deleted and what is kept (orders and tax records, by law);
    - type to confirm;
    - done.
34. **Privacy policy and Terms:** readable long text in Tamil and English.
35. **Grievance officer:**
    - officer name, designation, email, phone and address (with a "not appointed yet" state);
    - "Raise a grievance" form (category, description, optional order);
    - **My grievances**: ticket number, "Acknowledge by", "Resolve by", status.
36. **Help and support:** FAQs and contact.

### F. Maker (seller)

37. **Open your shop:** 2–3 steps: shop name, shop link (@handle with available / taken check), what you make (category).
38. **My shop (dashboard):**
    - status card (Draft, In review, Live, Paused, Suspended);
    - **Orders · 3 new** row;
    - today's summary (orders, ₹ earned);
    - cover photo;
    - setup checklist (Details, Pickup area, Opening hours, Verification);
    - products list;
    - "See how buyers see it";
    - pause / resume;
    - send for review.
39. **Shop details:** story in Tamil and English, pickup / local delivery toggles, delivery fee.
40. **Pickup area:**
    - map pin;
    - "Use my location";
    - area (public);
    - pincode;
    - exact address and landmark (private, shown only after accepting);
    - privacy note.
41. **Opening hours:** per day, add time ranges, mark closed.
42. **Verification (KYC):**
    - legal name, PAN, bank account number, IFSC, FSSAI number (food makers);
    - states: not started, submitted, in review, approved (Verified badge), rejected (with reason; resubmit), expired;
    - "Only the last 4 digits are stored" note;
    - payouts blocked until verified.
43. **Products:** tabs Drafts, Live, Paused, Archived; "Add a product".
44. **Product editor (3 steps):**
    1. Photos: up to 8, choose the cover, upload progress.
    2. Details: name in Tamil and English, category, description, price "incl. GST", stock stepper, options (size / flavour / weight with their own price and stock), "Made after the order" with days, how buyers can get it.
    3. Review and publish: missing-items checklist; "Publish"; autosave status ("All changes saved").
45. **Post a fresh batch:** 3 taps: photo, quantity, ready time.
46. **Orders inbox:**
    - tabs New (with count) / In progress / Done;
    - order cards with "Accept or reject by 9:00 pm";
    - new-order sound and vibration.
47. **Order detail (maker):**
    - Accept / "Can't take it" (reason sheet);
    - then "Start making it" → "Mark ready to collect" / "Out for delivery";
    - **Hand over**: enter the buyer's 6-digit code, with tries left;
    - "Cancel this order" (reason sheet, full refund warning);
    - address after accepting (delivery);
    - timeline;
    - message the buyer.
48. **Dispute response:** buyer's complaint and photos, write a response, add photos.
49. **Reviews (maker):** list with reply (one reply per review).
50. **Earnings and payouts:** daily settlement batches, gross, deductions (commission, GST, TCS, TDS), net, paid / pending; "Payouts start after verification" state.
51. **Custom requests inbox:** nearby requests, request detail (voice note player, photo), send a quote (price, date, note).
52. **Festival pre-order setup:** choose a festival, slot cap, fulfilment date, products.
53. **Group orders received:** combined order view.
54. **Maker notification settings:** daily summary, low-stock alerts, "post today's batch" reminder time.

### G. Public web pages (open in a browser)

55. **Share link preview:** product or shop, with an "Open in app" button and store badges.
56. **Gift recipient page:** play the voice note or read the card, pick a delivery slot, confirm the address. No sign-in needed.

### H. Admin console (web, Varor staff)

57. **Staff sign-in:** phone OTP, then a 6-digit authenticator app code. First-time setup: QR code, backup codes. Session-timeout warning modal (30 minutes idle).
58. **Dashboard:** queue counts (new KYC, disputes, reports, refunds waiting, overdue grievances), today's orders and GMV, alerts.
59. **Users:** search; user detail with orders, reports and status; suspend with a reason.
60. **Sellers:** list with filters; seller detail; suspend flow (hide listings, handle open orders: complete or refund, hold payouts); reinstate.
61. **KYC queue:** list → review screen (masked PAN and bank last 4, FSSAI) → approve / reject with a reason.
62. **Product moderation:** held and reported products; hold, remove, restore.
63. **Orders:** search by code or phone; order detail with full event timeline, payments and refunds.
64. **Refunds:** create a full or partial refund (role limit shown: support ₹2,000, ops ₹5,000), "Waiting for approval" queue, approve / reject.
65. **Disputes:** evidence from both sides, decision (refund amount or no refund) with a reason.
66. **Reports queue:** filter by type; action (hold content) or dismiss.
67. **Grievances:** list with "Acknowledge by" / "Resolve by" and overdue highlighting; acknowledge; resolve with a resolution note.
68. **Settlements:** batches per maker per day, approve, export CSV, mark paid (with a bank reference).
69. **Reconciliation report:** matched, mismatched, missing.
70. **Commission rules:** current rules; propose a change; second-admin approval.
71. **Audit log:** search by staff, action, target and date; before / after diff view.
72. **Staff and roles:** invite staff and assign a role (support, ops, finance, admin, super admin).
73. **Festival campaigns:** create a campaign (names in Tamil and English, dates, city, banner).

## Component library to deliver

Buttons (primary, secondary, destructive, icon), chips, segmented tabs, cards, product card, maker avatar with badge, inputs (with error and help text), OTP boxes, stepper, toggles, radio list, time-slot chips, bottom sheet, dialog, toast, banners (offline, info, warning), status pills (one per order status), progress timeline, pickup code card, rating stars, photo uploader with progress, voice-note recorder and player, empty-state illustrations, skeleton loaders, data tables, filters and audit diffs (admin).

## Hand-off

- Name every frame "Section-Number Screen – State" (e.g. "D-25 Order detail – Ready to collect").
- Show at least one Tamil version of each main screen.
- Include dark-mode versions.
- Export the tokens as JSON, so developers can map them into the app's theme.
