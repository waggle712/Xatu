# Launch sign-off list (prompt 30)

Everything a person outside the code must approve before **real money** or a **public launch**.
Real money stays off (the API refuses `rzp_live_` keys) until every item marked **money** is
signed and the pre-launch tests (prompt 22) pass on staging. Tick an item only with the name of
who signed and the date; keep the signed documents outside this public repo.

Items gathered from the code and `docs/PROGRESS.md`. Where a law is named, the lawyer confirms
whether and how it applies; this list doesn't decide that.

## Lawyer

| #   | Item                                                                                                                                                                                                                                                                                               | Where in the product                                 | Blocks              |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- | ------------------- |
| L1  | **Privacy policy and terms** are drafts written from what the app does (`LEGAL_TEXTS_FINAL = false` shows a draft notice). Final text in Tamil and English.                                                                                                                                        | `packages/shared/src/legal.ts`, `/privacy`, `/terms` | Public launch       |
| L2  | **Legal entity name and address** shown in the texts and store listings.                                                                                                                                                                                                                           | `LEGAL_ENTITY_NAME`, `LEGAL_ENTITY_ADDRESS`          | Public launch       |
| L3  | **Grievance officer** named, with contact; response times in the texts (e-commerce and IT rules). Today the screen says "coming soon". The web account-deletion page (`/account-deletion`, required by Play) sends people who can't open the app to this officer, so Play submission needs it too. | `GRIEVANCE_OFFICER_*`, grievance screen              | Store submission    |
| L4  | **Minimum age** 18+ on the consent screen.                                                                                                                                                                                                                                                         | consent screen                                       | Public launch       |
| L5  | **Where data lives and who processes it:** AWS Mumbai; Firebase, PostHog (EU), Sentry, Expo push, Cloudflare, Razorpay. Cross-border transfer wording.                                                                                                                                             | `store/privacy-labels.md`                            | Public launch       |
| L6  | **Retention after deletion:** order, tax, KYC and dispute records kept `RETENTION_YEARS` (8); the shop name inside buyers' order records and anonymised review text stay.                                                                                                                          | `privacy-data-map.md`                                | Public launch       |
| L7  | **Store privacy labels and listing copy** match the policy.                                                                                                                                                                                                                                        | `store/`                                             | Store submission    |
| L8  | **Food sellers' licences (FSSAI):** KYC asks food makers for their FSSAI number and expiry, but nothing verifies it with FSSAI and buyers don't see it. Whether the marketplace must verify it and show it on the shop or product page.                                                            | KYC, shop page                                       | Public launch       |
| L9  | **Marketplace duties** (Consumer Protection (E-Commerce) Rules): seller details shown to buyers, refund and cancellation policy, complaint handling times.                                                                                                                                         | shop page, terms                                     | Public launch       |
| L10 | **Payment wording:** no "money held", "escrow" or "Protected Pay" until Razorpay and the lawyer confirm the flow. The app says "Paid".                                                                                                                                                             | checkout, order screens                              | **money**           |
| L11 | **Refund rules** as built: buyer cancels until the maker accepts; unclaimed gift refunded after 72 h; group order member cancels until the close; organiser cancels the group; maker reject refunds in full; suspended maker's orders refunded by default.                                         | terms; PROGRESS rows 17, 18, 28, 29                  | **money**           |
| L12 | **Gift texts to non-users:** we text a number the sender gave us (the recipient never agreed). Consent basis, and the text itself.                                                                                                                                                                 | `gifts.service.ts`                                   | Gift flag on        |
| L13 | **SMS rules (TRAI DLT):** sender id and templates registered with the SMS provider (not chosen yet). Which messages are service vs promotional.                                                                                                                                                    | `SMS_PROVIDER`                                       | SMS on              |
| L14 | **Marketing pushes:** opt-in screen, caps (1 per maker, 3 a day), quiet hours.                                                                                                                                                                                                                     | consent screen, notifications                        | `push_campaigns` on |
| L15 | **Breach duties:** CERT-In report within 6 hours; Data Protection Board and affected people. Contact person named with CERT-In. Log retention period CERT-In expects.                                                                                                                              | `runbooks/data-breach.md`                            | Public launch       |
| L16 | **Requests from police or courts:** who answers and how; no data from the console without a written request.                                                                                                                                                                                       | `runbooks/seller-suspension.md`                      | Public launch       |
| L17 | **User content:** reports, takedown times, and the maker suspension process.                                                                                                                                                                                                                       | console reports, suspension                          | Public launch       |
| L18 | **Custom requests and quotes, festival pre-orders, group orders:** these flows in the terms (who is responsible for a custom item, pre-order refunds if the maker can't deliver).                                                                                                                  | terms                                                | Each flag on        |

## Chartered accountant (CA)

| #   | Item                                                                                                                                                                                                            | Where                                 | Blocks           |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- | ---------------- |
| C1  | **GST on items:** prices are tax-inclusive with no per-item GST split; many home makers aren't GST-registered. Whether to split, and at what rates.                                                             | orders, invoices                      | **money**        |
| C2  | **TCS (Sec 52), 0.5%** on item value including GST, excluding delivery: the base, whether it applies to unregistered makers, and the GSTR-8 timing (recorded at settlement, possibly the month after the sale). | `finance_rates`, `settlement-math.ts` | **money**        |
| C3  | **TDS (194-O), 0.1%**: the base, small-seller exemption, and the return timing.                                                                                                                                 | same                                  | **money**        |
| C4  | **Commission:** rate (0% today) and GST on it (18% placeholder).                                                                                                                                                | `commission_rules`, `finance_rates`   | **money**        |
| C5  | **GST on Razorpay fees** (kept in its own ledger account).                                                                                                                                                      | ledger                                | **money**        |
| C6  | **Delivery fee:** whose income, and its GST.                                                                                                                                                                    | orders                                | **money**        |
| C7  | **Invoices:** who issues them (maker or marketplace), numbering, and for gifts (paid by the sender, delivered to someone else) and group orders (one invoice per member).                                       | not built                             | **money**        |
| C8  | **Pre-orders paid in full weeks ahead:** time of supply.                                                                                                                                                        | festivals                             | Festival flag on |
| C9  | **Settlement after 48 h** and payouts by finance-approved CSV; no clawback after payout (disputes only before settlement).                                                                                      | settlements                           | **money**        |
| C10 | **Retention period** `RETENTION_YEARS` = 8.                                                                                                                                                                     | privacy                               | Public launch    |
| C11 | **Reconciliation assumptions** to check on the first real settlement report: Razorpay's `fee` includes `tax`; refunds are deducted from settlements.                                                            | reconciliation                        | First live week  |

## Razorpay

| #   | Item                                                                                                                                           | Blocks    |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| R1  | Live account activated for a marketplace (KYC, business category), and whether payouts to makers go through Razorpay Route or our CSV payouts. | **money** |
| R2  | Webhook fixtures re-recorded from real test-mode deliveries (`apps/api/test/fixtures/razorpay/README.md`).                                     | **money** |
| R3  | Confirmation of the payment flow wording (see L10).                                                                                            | **money** |

## Money code review

Done by Claude Code on 24 Dec 2026, at the owner's request (there is no second developer). Read in
full: checkout and pricing, payments and webhooks, refunds, the ledger, settlements, payouts and
reconciliation; and the money parts of customised products, custom requests, festival pre-orders,
gifts and group orders. What it found and fixed is in `PROGRESS.md` ("Money code review").

**The same tool wrote and reviewed this code, so this is not an independent review.** Before live
keys are switched on, have one outside developer read `apps/api/src/modules/payments` and
`apps/api/src/modules/ledger`. The CA and Razorpay items above are separate and still open.

## Not legal, but still blocking launch

- Pre-launch tests (prompt 22) **on staging**; RDS timings in `runbooks/restore.md`.
- SMS provider and KYC (PAN / bank) provider chosen; today both are fakes.
- Domain chosen; universal links / App Links files served; `EAS_PROJECT_ID` set.
- Crash-free sessions ≥ 99.5% on the internal beta (see `analytics.md`).
- Update signing certificate made and committed (`apps/mobile/certs/certificate.pem`), private
  key kept off the repo (see `release.md`).
- On a release build: photo picking and voice notes work (Android microphone permission fixed
  on 15 Dec 2026; see `store/privacy-labels.md`).
- Store accounts: the owner's personal ones first (27 Dec 2026), then the app moves to the
  company's accounts once it is registered.
- The first release takes no payments (`online_orders` off), so the items that block **money** wait;
  the ones that block **store submission** and **public launch** don't.
- **The 20% offer** the Home film announces: who pays, cap and end date, and the discount itself,
  before ordering opens.
