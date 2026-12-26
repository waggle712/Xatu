#!/usr/bin/env bash
# Run once on the owner's Mac after the stack exists. Fills xatu/<stage>/app with fresh random
# secrets and the names of the settings the owner must add in the AWS console. Never prints or
# replaces a value that is already there (STAFF_MFA_KEY and PICKUP_CODE_SECRET must not change).
set -euo pipefail
: "${AWS_PROFILE:?set AWS_PROFILE}" "${API_DOMAIN:?for example api-staging.example.com}"
export AWS_REGION=ap-south-1 AWS_PAGER=""
STAGE=${STAGE:-staging}
ID=xatu/$STAGE/app
umask 077
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT

if ! aws secretsmanager get-secret-value --secret-id $ID --query SecretString --output text >"$tmp/old" 2>"$tmp/err"; then
  grep -q ResourceNotFoundException "$tmp/err" || { cat "$tmp/err" >&2; exit 1; }
  echo '{}' >"$tmp/old"
fi
{
  printf 'JWT_SECRET=%s\n' "$(openssl rand -base64 48)"
  printf 'PICKUP_CODE_SECRET=%s\n' "$(openssl rand -base64 48)"
  printf 'OTP_CODE_SECRET=%s\n' "$(openssl rand -base64 48)"
  printf 'STAFF_MFA_KEY=%s\n' "$(openssl rand -base64 32)"
  printf 'APP_DB_PASSWORD=%s\n' "$(openssl rand -hex 24)"
  printf 'API_DOMAIN=%s\n' "$API_DOMAIN"
  printf 'FIREBASE_PROJECT_ID=%s\n' "${FIREBASE_PROJECT_ID:-varor-edc6e}"
  # The owner adds these in the console.
  printf '%s=\n' FIREBASE_SERVICE_ACCOUNT R2_ACCOUNT_ID R2_ACCESS_KEY_ID R2_SECRET_ACCESS_KEY R2_BUCKET MEDIA_PUBLIC_BASE_URL \
    RAZORPAY_KEY_ID RAZORPAY_KEY_SECRET RAZORPAY_WEBHOOK_SECRET SENTRY_DSN POSTHOG_API_KEY \
    ADMIN_DOMAIN ADMIN_FIREBASE_API_KEY ADMIN_FIREBASE_APP_ID WEB_DOMAIN SUPPORT_EMAIL LEGAL_ENTITY_NAME LEGAL_ENTITY_ADDRESS \
    GRIEVANCE_OFFICER_NAME GRIEVANCE_OFFICER_EMAIL GRIEVANCE_OFFICER_PHONE GRIEVANCE_OFFICER_ADDRESS APPLE_TEAM_ID ANDROID_CERT_SHA256 APP_STORE_URL PLAY_STORE_URL
} >"$tmp/new"
jq -n --rawfile new "$tmp/new" --slurpfile old "$tmp/old" '
  ($new | split("\n") | map(select(. != "") | capture("^(?<key>[^=]+)=(?<value>.*)$")) | from_entries)
  + ($old[0] | with_entries(select(.value != "")))' >"$tmp/out"
aws secretsmanager put-secret-value --secret-id $ID --secret-string "file://$tmp/out" --query VersionId --output text >/dev/null
echo "Saved. Still empty: $(jq -r 'to_entries | map(select(.value == "") | .key) | join(", ")' "$tmp/out")"
