# Joining and leaving

## Your first day

You need a Mac or Linux laptop, Node 24, pnpm 12 and Docker Desktop. For the phone app also Android Studio, and Xcode on a Mac.

```bash
git clone https://github.com/waggle712/Xatu.git varor && cd varor
npm install -g pnpm@12 && pnpm install
pnpm db:up
cp apps/api/.env.example apps/api/.env        # the comments say what each line is
cp apps/admin/.env.example apps/admin/.env.local
cp apps/mobile/.env.example apps/mobile/.env
pnpm db:migrate && pnpm db:seed
pnpm test
pnpm dev
```

Keep the folder outside iCloud, Dropbox and OneDrive: they remove files while tools read them.

Then read [architecture.md](architecture.md) and [git-workflow.md](git-workflow.md), and take a task marked easy. Your first pull request should be small; the point is to walk the whole way once.

## Who does what when someone joins

|                                                                                                | Who         |
| ---------------------------------------------------------------------------------------------- | ----------- |
| 1. Employee record, department, manager (console → People)                                     | HR          |
| 2. Console sign-in, and only the permissions the job needs                                     | Super admin |
| 3. GitHub access: asked for by the manager, given by the CTO. "Write" at most                  | CTO         |
| 4. Expo or AWS access only if the job needs it, with their own sign-in and 2-step verification | CTO         |
| 5. First task and a named reviewer                                                             | Tech Lead   |

A job title gives no access by itself. Nobody shares a sign-in. New developers never get production access.

## Leaving

The same day, by the CTO unless noted:

- [ ] Console sign-in off and permissions removed (HR, in **Leaving**)
- [ ] GitHub access removed; their open branches handed over
- [ ] AWS, Cloudflare, Firebase, Razorpay, Expo, Sentry and store accounts removed
- [ ] Any shared key they could read is replaced
- [ ] Tasks, bugs and open incidents given to someone (Tech Lead)
- [ ] Code owner lines and alarm e-mails changed
- [ ] Nothing deleted: their history stays
