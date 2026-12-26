# From task to release

| Branch                 | For                                 | Goes into                        |
| ---------------------- | ----------------------------------- | -------------------------------- |
| `main`                 | What is, or could be, in production | –                                |
| `develop`              | What the test server runs           | `main`, by a release             |
| `feature/<short-name>` | Something new                       | `develop`                        |
| `bugfix/<short-name>`  | A normal fix                        | `develop`                        |
| `release/v1.2.0`       | Getting a release ready             | `main`, then back into `develop` |
| `hotfix/<short-name>`  | Production is broken now            | `main`, then back into `develop` |

Older branches are called `feat/…` and `fix/…`; leave them.

> `develop`, branch protection and automatic releases start when the owner has done [github-setup.md](github-setup.md). Until then, pull requests go to `main` and the owner releases by hand.

## A normal change

1. Take a task in the staff console (**My tasks**). It has a code such as `VAR-TASK-0042`.
2. `git switch develop && git pull && git switch -c bugfix/late-order-label`
3. Make it, with tests. Small commits that say **why**.
4. Before pushing: `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test`
5. Open a pull request into `develop`. Fill in the template, with the task code.
6. **All checks** must be green. Nobody merges a red one.
7. Someone else reviews. Fix or answer every comment.
8. Merge with a merge commit. The test server updates itself; QA checks it there.

Add the branch and pull request to the task or bug in the console (the card **On GitHub** on its page), so anyone can follow a release back to who did what and why.

## Reviewing

Look for, in this order: money and data that could go wrong; who is allowed; what happens offline or twice; tests that would really fail; then how it reads. Say what must change and what is only a wish. You may not approve your own change.

Money, sign-in, database and `infra` changes always need the owner too ([CODEOWNERS](../../.github/CODEOWNERS)).

## A release

1. `release/v1.2.0` from `develop`. Only fixes go in now.
2. In the console, **Engineering and DevOps → Releases → New release**: version, what changed, known problems, the exact commit.
3. QA tests that commit on the test server and signs.
4. The Tech Lead signs. Then the CTO.
5. Pull request into `main`; merge; release; look at health for 30 minutes.
6. Mark it as released in the console. Merge `main` back into `develop`.

A new commit, a changed text, or a bug added or taken out after signing means signing again: the signatures belong to what people read.

**Version numbers.** 1.**0**.0 → 1.**1**.0 new features; 1.1.0 → 1.1.**1** only fixes; **2**.0.0 when older apps stop working.

## Hotfix

Only for a P0 in production. Branch from `main`, smallest possible change, one reviewer, checks still green, one QA check of the broken thing. The CTO approves, by phone if needed, and it is written down the same day: release record, incident, what we learn. Then merge into `develop`.

## Never

- Push to `main` or `develop`, or force-push a shared branch
- Merge with red checks
- Remove or rename a database column in the same release that stops using it
- Put real customer data on a laptop or the test server
