# Runbook: data breach (CERT-In report within 6 hours)

Personal data (phone numbers, addresses, KYC, chat, photos) exposed, or credible signs of it:
a leaked secret, unknown admin logins, a database snapshot made public, a bucket opened, a
vendor telling us their systems were breached.

**The clock starts when anyone on the team notices**, not when it's confirmed. CERT-In must get a
report **within 6 hours of noticing** (CERT-In Directions of 28 April 2022). Under the DPDP Act
2023 and its rules, the Data Protection Board and every affected person must also be told
(the Board gets a detailed report within 72 hours). **The lawyer confirms these duties and the
wording before launch** (see [`../launch-signoff.md`](../launch-signoff.md)).

## Roles

- **Incident lead:** the owner (or whoever noticed, until the owner answers).
- **Tech:** whoever is on call for the API.
- **Lawyer:** reviews every outside message (CERT-In, Board, users) before it's sent, when
  reachable inside the 6 hours. If not reachable, send the CERT-In report anyway; it can be updated.

## Hour 0–1: contain

1. Start a timeline document (outside the public repo): every action with the IST time.
2. **Stop the leak, keep the evidence:**
   - Leaked secret: rotate it in AWS Secrets Manager / the vendor console, then redeploy API and
     worker. Know what each rotation breaks first:

     | Secret                                            | Rotating it also…                                                                                                                                                                                                                                                                                                                                                                                         |
     | ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
     | `JWT_SECRET`                                      | signs everyone out (staff too). Nothing else, because `PICKUP_CODE_SECRET` is separate (required in production).                                                                                                                                                                                                                                                                                          |
     | `PICKUP_CODE_SECRET`                              | changes every handover code (buyers see a new one; makers' entry still works with the new code), **breaks every gift and group-order link** (unclaimed gifts then refund after 72 h; send new links by hand), and makes stored gift-recipient phone hashes unmatchable (the deletion check for gifts on the way and the sign-up count stop matching old gifts). Rotate only if this secret itself leaked. |
     | Database password                                 | nothing beyond a redeploy.                                                                                                                                                                                                                                                                                                                                                                                |
     | `RAZORPAY_KEY_SECRET` / `RAZORPAY_WEBHOOK_SECRET` | payments fail until the new value is in both Razorpay and our secrets; set the webhook secret in the dashboard first, then ours. Turn `checkout` off during the swap.                                                                                                                                                                                                                                     |
     | R2 / Cloudflare keys                              | uploads fail until redeployed; existing photos keep working.                                                                                                                                                                                                                                                                                                                                              |
     | Firebase service account                          | sign-in fails until redeployed.                                                                                                                                                                                                                                                                                                                                                                           |

   - Unknown staff access (from a trusted machine with production access):
     `pnpm --filter api staff deactivate --phone <their phone> --by <your phone> --reason "..."`,
     and `reset-mfa` the same way for anyone whose authenticator may be exposed.
   - Open bucket / public snapshot: make it private; don't delete it (evidence).
   - Compromised server: take it out of service (scale to 0 / detach), **snapshot it first**.
3. Turn kill switches off if the breach runs through them (`checkout`, `seller_signups`,
   `push_campaigns`).
4. Save logs now: ALB and API logs, CloudTrail, staff audit log export, Sentry events. CERT-In
   requires logs to be kept and handed over on request.

## Hour 1–5: scope

- What data, how many people, which time window, still exposed or not.
- Query the staff audit log and admin sessions for the window. Check `retained_records` too
  (deleted accounts' records are in scope).

## Before hour 6: report to CERT-In

- Email **incident@cert-in.org.in** with the incident report form from https://www.cert-in.org.in
  (Incident Reporting form). Include: what happened, when noticed, systems affected, data
  types, what was done, contact person.
- Unknown facts are written as "under investigation". Send updates as they're learned.
- Keep the sent email and any reference number in the timeline.

## Within 72 hours

- **Data Protection Board:** the detailed report (nature, extent, timing, likely impact, measures,
  findings about the cause), in the format the Board prescribes. Lawyer drafts.
- **Affected people:** a plain message in Tamil and English: what happened, what data, what we
  did, what they can do (watch for calls asking for OTPs, etc.), and the grievance contact. Sent
  by SMS/push as a service notice (not marketing). Lawyer approves the text.
- **Razorpay / Firebase / other processors:** tell them if their credentials or data were involved.

## After

- Root cause and fix, written up; a test that would have caught it.
- Update this runbook with what was slow or unclear.
