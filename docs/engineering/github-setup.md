# What the owner switches on

Needs the owner's GitHub sign-in (`waggle712`); a "write" account can't do this. Do the parts in order. Each can be undone on the same page.

## 1. Protect the branches (10 minutes)

1. Create `develop` from `main`: repository page → branch menu → type `develop` → **Create branch**.
2. **Settings → Rules → Rulesets → New branch ruleset**, name `Protected branches`, enforcement **Active**.
   - Target branches: `main` and `develop`.
   - Turn on: **Restrict deletions**, **Block force pushes**, **Require a pull request before merging**, **Require status checks to pass** → add **All checks**.
   - Pull request: required approvals **1**, **Dismiss stale approvals**, **Require review from Code Owners**.
   - Leave the bypass list empty.
3. **Settings → General**: only "Allow merge commits"; turn on "Automatically delete head branches".
4. **Settings → Actions → General**: workflow permissions **Read repository contents**; don't allow Actions to approve pull requests.
5. **Settings → Code security**: turn on Dependabot alerts, secret scanning and push protection.

> **While one person writes all the code**, set required approvals to **0** and leave Code Owners off, or nothing can be merged: GitHub doesn't let you approve your own pull request. Green checks are still required. Change it to 1 the day a second developer joins.

## 2. Automatic releases to the test server

Off until this is done; nothing breaks before.

1. AWS, once (creates one role, costs nothing):
   ```bash
   aws cloudformation deploy --profile varor-staging --region ap-south-1 --stack-name varor-github-deploy \
     --template-file infra/staging/github-deploy.yml --capabilities CAPABILITY_IAM \
     --parameter-overrides ServerId=<ServerId output of xatu-staging> RepositoryArn=<ARN of varor-staging in ECR>
   ```
2. **Settings → Environments → New environment** `staging`. Deployment branches: only `develop`. No reviewers.
3. Variables of that environment: `AWS_DEPLOY_ROLE` (the stack's RoleArn), `API_DOMAIN`, `ADMIN_FIREBASE_API_KEY`, `ADMIN_FIREBASE_APP_ID`, `FIREBASE_PROJECT_ID`. All are public values; no secret goes here.
4. **Settings → Secrets and variables → Actions → Variables**: `STAGING_DEPLOY` = `on`. This one belongs to the repository, not the environment.
5. Merge something small into `develop` and watch **Actions → Staging**.

To stop: delete `STAGING_DEPLOY`. To take the access away: delete the AWS stack.

**Test builds of the app**: after `eas init` ([release.md](../release.md)), connect the repository on expo.dev (project → GitHub) and let it build `develop` with the `preview` profile. Then no Expo key is stored in GitHub. Builds count against the Expo plan. Not set up or tried yet.

## 3. Production, later

There is no production server, so there is no production workflow: a button that does nothing would only look safe. When it is built ([deploy.md](../deploy.md)), add an environment `production` with **Required reviewers** (the CTO), **Prevent self-review**, deployment branch `main`, and its own AWS account and role.

## 4. GitHub in the staff console

The console reads branches, pull requests and checks. The repository is public, so it works without a key, up to 60 questions an hour. For more, or if the repository becomes private: **GitHub → Settings → Developer settings → Fine-grained tokens**, only this repository, **read-only** for Contents, Pull requests, Actions, Deployments and Metadata. Put it in AWS Secrets Manager → `xatu/staging/app` → `GITHUB_TOKEN`. Never in chat or a file.

## If the repository becomes private

Protected branches and environments are free for public repositories. For a private one they need GitHub Pro (personal account) or Team (organisation).
