# Runbook: suspending a maker

For fraud, food safety, abuse, or a legal demand. Suspension hides the shop at once, stops new
orders, and holds the maker's payouts until a decision.

## Before you act

- Write down why, with evidence (report ids, order codes, screenshots stored in the console, not
  in chat). The reason is required and audited.
- Food safety or a threat to someone's safety: suspend first, investigate after.
- Anything else: a second staff member (admin) agrees first.

## Steps (console → Sellers → the maker)

1. **Open orders:** the suspend screen lists the maker's open orders. For each, choose:
   - **Refund** (the default): the order is cancelled, stock released, the buyer refunded in full.
   - **Complete**: only for orders the buyer already received (e.g. handed over, code not entered).
     Anything not chosen is refunded in full.
2. **Suspend** with the reason. At once: the shop and its products are hidden, new orders and
   payments are refused, and payouts are held (`payouts_held`). A payment already in flight for
   this maker is refunded when it lands.
3. **Buyers** get the ordinary refund notices. Don't message them about the reason.
4. **The maker** gets no automatic message about the suspension: call or message them yourself,
   with the reason in plain words. If they disagree, point them to the grievance screen in the
   app (Help → Grievance) or the grievance officer's email.

## After

- **Reinstate** (console, admin, with reason) if the investigation clears them. The shop comes back
  paused; the maker reopens it. Release the payout hold separately (finance).
- **Money owed to a suspended maker** stays held. Release, partial release or offset against
  refunds is finance's call, recorded with reversing entries, never by editing balances.
- **Legal demand / police:** don't hand over data from the console. Forward to the owner and the
  lawyer; data goes out only on a written legal request, logged.
- If the case involves personal data leaking (a maker misusing buyers' addresses), also follow
  [data-breach.md](data-breach.md).
