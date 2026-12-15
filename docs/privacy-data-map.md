# Privacy data map (prompt 21)

What happens to each table when someone deletes their account. The source of truth is
`apps/api/src/modules/privacy/data-map.ts`; `data-map.spec.ts` fails when a new table has no
entry, so update both when the schema changes.

## The flow

1. **Request** (`POST /me/deletion`): needs a fresh SMS code for the account's own number
   (signed in within the last 10 minutes). Refused while anything is open: the person's orders,
   their shop's orders, disputes, refunds, a payout still owed, held payouts, or staff access.
2. **At once:** every session is revoked (old refresh tokens give 401), push tokens are deleted,
   the shop is closed and hidden, and the person is signed out on every device.
3. **Cooling-off:** 30 days. Signing in again with the same number cancels the deletion (the
   shop comes back paused, so the maker reopens it on purpose).
4. **Wipe** (daily job, 03:00 IST): order, shop, KYC, dispute and grievance records are copied
   to `retained_records` (insert-only for the app, kept for `RETENTION_YEARS`), then the live
   rows are anonymised or deleted as below, in one transaction. Afterwards the Firebase user
   and photo files are deleted through the outbox (`identity.user_deleted`).
5. **Later:** the same phone number can sign up again; it becomes a new, unrelated account.

Kept on purpose: the ledger and payments (money records, no personal text), consent history
and the deletion record (proof), staff audit logs, and review text without the name.

## Table by table

| Table                  | Action    | What happens                                                                                                                                                                                |
| ---------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| User                   | anonymise | Row kept (orders, ledger and audit point to it); phone and Firebase id replaced, name and city cleared.                                                                                     |
| Session                | delete    | Revoked at the request, deleted at the wipe (IP, device).                                                                                                                                   |
| DeviceToken            | delete    | Deleted at the request.                                                                                                                                                                     |
| ConsentRecord          | retain    | Proof of what was agreed and when; holds only purpose, version and times.                                                                                                                   |
| AccountDeletion        | retain    | Proof of the deletion; no personal data.                                                                                                                                                    |
| RetainedRecord         | retain    | The retention store itself; purged after retain_until by an operator.                                                                                                                       |
| SellerProfile          | anonymise | Copied to retention (kind shop); name, handle, story, area, pickup point and location cleared; status closed.                                                                               |
| SellerKyc              | anonymise | Copied to retention (kind kyc) for tax law; legal name, PAN and bank details cleared.                                                                                                       |
| ShopFollow             | delete    | Follows by the person and of their shop.                                                                                                                                                    |
| Category               | none      | Catalogue.                                                                                                                                                                                  |
| Product                | anonymise | Listings archived; photos deleted with the media.                                                                                                                                           |
| ProductVariant         | none      | Prices and stock.                                                                                                                                                                           |
| StockMovement          | none      | Stock history (ids and counts).                                                                                                                                                             |
| ProductMedia           | delete    | Links to the deleted photos.                                                                                                                                                                |
| SavedProduct           | delete    | The wishlist.                                                                                                                                                                               |
| MediaAsset             | delete    | Files deleted (outbox, after commit); rows marked rejected (account_deleted).                                                                                                               |
| Address                | delete    | Saved addresses.                                                                                                                                                                            |
| Cart                   | delete    | The bag.                                                                                                                                                                                    |
| CartItem               | delete    | The bag.                                                                                                                                                                                    |
| InventoryReservation   | none      | Stock holds (ids and counts), expire on their own.                                                                                                                                          |
| Order                  | retain    | Tax and consumer law: copied to retention (kind order, with the delivery address and payer); live address cleared. The shop name in seller_snapshot stays in the buyer’s own order history. |
| OrderItem              | retain    | Line items (titles, prices); copied with the order.                                                                                                                                         |
| OrderEvent             | none      | Status history (ids, times, actor role).                                                                                                                                                    |
| Payment                | retain    | Financial record (provider ids and amounts).                                                                                                                                                |
| PaymentWebhookEvent    | anonymise | Kept for reconciliation; payer phone, email and UPI id removed from the payload.                                                                                                            |
| RefundRequest          | retain    | Financial record (amounts, status, staff reason).                                                                                                                                           |
| CommissionRule         | none      | Platform config.                                                                                                                                                                            |
| CommissionRuleProposal | none      | Platform config (staff ids).                                                                                                                                                                |
| LedgerAccount          | none      | Accounts named by id only.                                                                                                                                                                  |
| LedgerTransaction      | retain    | Append-only ledger (ids and amounts).                                                                                                                                                       |
| LedgerEntry            | retain    | Append-only ledger (ids and amounts).                                                                                                                                                       |
| IdempotencyRecord      | delete    | The person’s own; and every expired record each night (they can copy order views).                                                                                                          |
| Review                 | anonymise | Rating and text stay (the maker’s earned rating), shown without a name; photos deleted; a deleted maker’s replies cleared.                                                                  |
| Report                 | anonymise | Kept for moderation history; free-text details cleared.                                                                                                                                     |
| Dispute                | retain    | Copied to retention (kind dispute); live description and evidence photos removed; a deleted maker’s answer cleared.                                                                         |
| Grievance              | retain    | IT Rules record: copied to retention (kind grievance); live description cleared.                                                                                                            |
| OrderMessage           | anonymise | The person’s messages emptied; the other side’s stay.                                                                                                                                       |
| Notification           | delete    | The person’s inbox.                                                                                                                                                                         |
| NotificationDelivery   | delete    | Removed with the notifications.                                                                                                                                                             |
| StaffMember            | none      | Deletion is refused while staff access is active.                                                                                                                                           |
| StaffMfa               | none      | Staff only; removed when access is removed.                                                                                                                                                 |
| AdminSession           | none      | Staff only; ended when access is removed.                                                                                                                                                   |
| AdminAuditLog          | retain    | Append-only audit of staff actions (legal and security record).                                                                                                                             |
| OutboxEvent            | none      | Ids only; the deletion event carries the Firebase id until processed.                                                                                                                       |
| SearchTransliteration  | none      | Search dictionary.                                                                                                                                                                          |
| FinanceRate            | none      | Tax rates.                                                                                                                                                                                  |
| SettlementBatch        | retain    | Payout record (ids and amounts).                                                                                                                                                            |
| SettlementLine         | retain    | Payout record (ids and amounts).                                                                                                                                                            |
| ReconciliationRun      | none      | Finance checks.                                                                                                                                                                             |
| ReconciliationItem     | retain    | Finance checks (provider ids and amounts).                                                                                                                                                  |
| ReconciliationIssue    | retain    | Finance checks (ids and amounts).                                                                                                                                                           |
| Batch                  | retain    | A shop's batch (no personal data); goes with the shop.                                                                                                                                      |
| FeatureFlag            | none      | Platform config.                                                                                                                                                                            |
| CustomRequest          | anonymise | Buyer's words and rounded point cleared; open ones cancelled. Voice note and photo go with the person's media.                                                                              |
| Quote                  | retain    | A maker's price and date; open quotes withdrawn with the shop.                                                                                                                              |
| CustomRequestReport    | anonymise | Moderation history; the note is cleared.                                                                                                                                                    |
| FestivalCampaign       | retain    | Platform festival calendar (no personal data).                                                                                                                                              |
| PreorderWindow         | retain    | A shop's pre-order window (no personal data); closed when the shop is deleted.                                                                                                              |
