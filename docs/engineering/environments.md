# Three separate places

|                         | Development                 | Staging                                | Production                               |
| ----------------------- | --------------------------- | -------------------------------------- | ---------------------------------------- |
| For                     | Building                    | Trying a release before people get it  | Real customers                           |
| State                   | Every laptop                | **Running**                            | **Not built yet** ([plan](../deploy.md)) |
| Code                    | Your branch                 | `develop`                              | A signed release from `main`             |
| API                     | `localhost:3000`            | `api-staging.varorapp.com`             | –                                        |
| Console                 | `localhost:3100`            | `admin-staging.varorapp.com`           | –                                        |
| App build (EAS profile) | `development`               | `preview`                              | `production`                             |
| Database                | Docker on the laptop        | Private AWS database                   | Its own, in its own AWS account          |
| Sign-in                 | Shortcut, laptop only       | Firebase staging project, test numbers | Its own Firebase project                 |
| Payments                | None, or Razorpay test mode | Razorpay **test mode**                 | Live, only after legal sign-off          |
| Pictures                | Local folder                | Staging bucket                         | Its own bucket                           |
| Secrets                 | `.env`, never committed     | AWS Secrets Manager                    | Its own Secrets Manager                  |
| Who releases            | You                         | GitHub, by itself                      | GitHub, after approvals                  |

## Rules

- A secret belongs to one place. Never copy one from another place.
- No real customer data outside production. Not even "just to test".
- `AUTH_DEV_BYPASS` is for laptops only. The API refuses live Razorpay keys today.
- Settings are listed, with no values, in each `.env.example`. The API checks them at start and stops with a clear message when one is missing.
- To see what a place runs, open **Engineering and DevOps → Deployments** in the console.
