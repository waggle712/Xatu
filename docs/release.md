# Releasing the app (prompt 30)

Two kinds of release:

- **A store build** (native code changed: a new library, permission, SDK or app version). Built
  by EAS, sent to the stores, reviewed by Google / Apple.
- **An over-the-air update** (JavaScript and assets only). Published with EAS Update to a
  channel, rolled out 10% → 50% → 100%, and reaches phones at their next launch.

Updates only reach builds with the same `version` in `apps/mobile/app.config.ts`
(`runtimeVersion: { policy: 'appVersion' }`). Bump the version for every store build that
changes native code, so an update can never land on a build that lacks what it needs.

## One-time setup

1. **Done 27 Dec 2026:** Expo project `@varor/varor`, its id is in `apps/mobile/app.config.ts`.
   On a new machine only `npx eas-cli login` is needed.
2. EAS environment variables (production and preview): `EXPO_PUBLIC_API_URL`,
   `EXPO_PUBLIC_WEB_URL`, `EXPO_PUBLIC_SENTRY_DSN`, `EXPO_PUBLIC_POSTHOG_KEY`,
   `GOOGLE_MAPS_ANDROID_API_KEY`, `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT`, and the
   Firebase files as EAS **file** variables named `GOOGLE_SERVICES_JSON` and
   `GOOGLE_SERVICE_INFO_PLIST` (they stay out of git, and a cloud build can't see them otherwise).
   For production they must be the files of `varor-live`; the build stops on any other project.
3. Play Console: create the app (`in.varor.app`), upload the first AAB by hand once, then make a
   service-account key for `eas submit`. App Store Connect: create the app; `eas submit` asks
   for an API key.
4. **Update signing, done 27 Dec 2026** (so phones accept only updates we signed):
   `npx expo-updates codesigning:generate --key-output-directory ../../../varor-keys --certificate-output-directory certs --certificate-validity-duration-years 10 --certificate-common-name "Varor"`.
   Commit `apps/mobile/certs/certificate.pem` (public). Keep the private key **outside the repo**
   (password manager / the release machine only). Every `eas update` then needs
   `--private-key-path <path to private-key.pem>`. Over-the-air updates are **off** in any build made
   without the certificate (it fails closed), so do this before the first beta or store build.
5. Store listings and privacy answers: [`store/listing.md`](store/listing.md),
   [`store/privacy-labels.md`](store/privacy-labels.md).

A `production` build stops with a list if a live setting, the live Firebase files, the Expo project
id or the update certificate is missing (`apps/mobile/app.config.ts`).

## Profiles and channels (`apps/mobile/eas.json`)

| Profile       | Who gets it                                | Channel       | Build                                          |
| ------------- | ------------------------------------------ | ------------- | ---------------------------------------------- |
| `development` | developers (dev client)                    | `development` | internal                                       |
| `preview`     | internal beta: owner, Mithun, pilot makers | `preview`     | internal (APK / ad hoc)                        |
| `production`  | the stores                                 | `production`  | AAB / App Store, auto-incremented build number |

## Store build

```bash
cd apps/mobile
npx eas-cli build --profile preview --platform all      # internal beta first
npx eas-cli build --profile production --platform all
npx eas-cli submit --profile production --platform android   # Play internal track, as a draft
npx eas-cli submit --profile production --platform ios       # TestFlight
```

Then in Play Console promote internal → closed testing (pilot) → production with a **staged
rollout** (start at 10%). Apple: phased release (7 days) on.

**Gate before production:** crash-free sessions ≥ 99.5% on the internal beta for at least 7
days with real use (Sentry → Releases → the beta release → Crash Free Sessions). See
[`analytics.md`](analytics.md#launch-dashboard).

## Over-the-air update with a staged rollout

**Not usable on Expo's free plan (tried 29 Dec 2026):** signed updates need the Production plan, and
our builds refuse unsigned ones. Until that changes, ship app fixes as a new store build.

```bash
cd apps/mobile
# 1. To the internal beta first; use it for a day.
npx eas-cli update --channel preview --message "Fix: <what>" --private-key-path <key>
# 2. Production at 10%.
npx eas-cli update --channel production --message "Fix: <what>" --rollout-percentage 10 --private-key-path <key>
# 3. Next day, if Sentry shows no new crash for that update group: 50%, then 100%.
npx eas-cli update:edit <update group id> --rollout-percentage 50
npx eas-cli update:edit <update group id> --rollout-percentage 100
```

Check each step: Sentry crash-free sessions for the update (the release name includes the
version; filter by the update id in the event's `expo-updates` context), PostHog `order_paid`
per hour not dropping, and support messages.

**Rollback:** `npx eas-cli update:revert-update-rollout` (during a rollout) or republish the
previous good group with `npx eas-cli update:republish --group <previous group id>`. Phones get
the old bundle at their next launch. Flag names may differ by CLI version: check
`npx eas-cli update --help` before the first real rollout and fix this file if they changed.

**Faster than an update:** if a feature is the problem, turn its server flag or kill switch off in
the console. That takes effect within a minute, without waiting for anyone to relaunch.
