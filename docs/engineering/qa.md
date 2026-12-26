# Testing and bugs

## Life of a bug

New → Triaged → Assigned → In progress → Fixed → Ready for QA → Testing → Verified → Closed

When the check fails: Testing → **Rejected** → In progress again. Bugs live in the staff console under **Engineering and DevOps → Bugs**, not on GitHub, because this repository is public.

|        | Means                                                 | Start              |
| ------ | ----------------------------------------------------- | ------------------ |
| **P0** | Money, sign-in or data is wrong, or nobody can use it | Now                |
| **P1** | Something important is broken with no way around it   | Same day           |
| **P2** | Broken, but there is a way around it                  | This release       |
| **P3** | Small or cosmetic                                     | When there is time |

A good report has: the steps, what should happen, what happens, where (app version, phone, staging or not) and a picture. Hide names and phone numbers in pictures.

The person who fixed a bug doesn't verify it.

## Before QA signs a release

On the test server, with the exact commit in the release:

- [ ] Sign up and sign in, new number and old
- [ ] Find a product: search, category, filters, reel
- [ ] Bag → checkout → pay (Razorpay test) → order. Also a payment that fails, then again
- [ ] Maker: accept, get ready, hand over. Buyer: review
- [ ] Refund from the console, by two different people
- [ ] Maker: new product with photos; new reel; both go through the check
- [ ] Every bug fixed in this release
- [ ] English and Tamil; light and dark; largest text; one small and one large phone
- [ ] Flight mode in the middle of things, then back
- [ ] The previous app version still works with the new API

Automatic tests run on every pull request; they don't replace this list.
