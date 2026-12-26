#!/usr/bin/env bash
# Reads the site's secrets with the server's own role and writes them to /run (memory only,
# root only). Prints names of missing settings, never values.
set -euo pipefail
: "${APP_SECRET_ID:?}" "${DB_SECRET_ID:?}" "${DB_HOST:?}"
ENV_DIR=${ENV_DIR:-/run/varor}
umask 077
mkdir -p "$ENV_DIR"

app=$(aws secretsmanager get-secret-value --secret-id "$APP_SECRET_ID" --query SecretString --output text)
db=$(aws secretsmanager get-secret-value --secret-id "$DB_SECRET_ID" --query SecretString --output text)

missing=$(jq -r '. as $s | ["API_DOMAIN","ADMIN_DOMAIN","APP_DB_PASSWORD","FIREBASE_PROJECT_ID","FIREBASE_SERVICE_ACCOUNT","JWT_SECRET","PICKUP_CODE_SECRET","OTP_CODE_SECRET","STAFF_MFA_KEY","R2_ACCOUNT_ID","R2_ACCESS_KEY_ID","R2_SECRET_ACCESS_KEY","R2_BUCKET","MEDIA_PUBLIC_BASE_URL"] | map(select(($s[.] // "") == "")) | join(", ")' <<<"$app")
[ -z "$missing" ] || { echo "Missing settings in $APP_SECRET_ID: $missing" >&2; exit 1; }

# Everything except what is only used to build other values. One setting per line, as typed.
jq -r --arg host "$DB_HOST" '
  . as $s
  | del(.APP_DB_PASSWORD, .API_DOMAIN, .ADMIN_DOMAIN, .ADMIN_FIREBASE_API_KEY, .ADMIN_FIREBASE_APP_ID, .WEB_DOMAIN)
  | .DATABASE_URL = "postgresql://xatu_api:\($s.APP_DB_PASSWORD | @uri)@\($host):5432/xatu?schema=public&sslmode=verify-full"
  | .PUBLIC_API_URL = "https://\($s.API_DOMAIN)"
  | .PUBLIC_WEB_URL = (.PUBLIC_WEB_URL // "https://\(if ($s.WEB_DOMAIN // "") == "" then $s.API_DOMAIN else $s.WEB_DOMAIN end)")
  | to_entries[] | select(.value != "") | "\(.key)=\(.value)"' <<<"$app" >"$ENV_DIR/app.env"

jq -r --arg host "$DB_HOST" '"DATABASE_URL=postgresql://\(.username | @uri):\(.password | @uri)@\($host):5432/xatu?schema=public&sslmode=require&sslaccept=strict"' <<<"$db" >"$ENV_DIR/migrate.env"

# For ensure-app-role: libpq settings as the owner, and the app user's password.
jq -r --arg host "$DB_HOST" '"PGHOST=\($host)\nPGUSER=\(.username)\nPGPASSWORD=\(.password)\nPGDATABASE=xatu\nPGSSLMODE=verify-full\nPGSSLROOTCERT=/certs/db-ca.pem"' <<<"$db" >"$ENV_DIR/owner.env"
jq -r '"APP_DB_PASSWORD=\(.APP_DB_PASSWORD)"' <<<"$app" >>"$ENV_DIR/owner.env"
jq -r '"API_DOMAIN=\(.API_DOMAIN)\nADMIN_DOMAIN=\(.ADMIN_DOMAIN)\nWEB_DOMAIN=\(.WEB_DOMAIN // "")"' <<<"$app" >"$ENV_DIR/site.env"
