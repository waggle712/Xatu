#!/usr/bin/env bash
# Runs on the server every 5 minutes (a systemd timer deploy.sh installs). Emails the owner when
# Redis or the disk is getting full, or the API, console or worker stopped answering: once when it
# starts, once a day while it lasts, and once when it is over. It lives outside the app, so it
# still works when the app doesn't. Prints what it found; no secrets, no customer data.
set -uo pipefail
STATE=${STATE_DIR:-/var/lib/varor}
REDIS_LIMIT=${REDIS_LIMIT:-75}
DISK_LIMIT=${DISK_LIMIT:-80}
DAY=86400
STAGE=${STAGE:-staging}
name="test server"; [ "$STAGE" = production ] && name="LIVE server"
: "${ECR_REPO:?}" "${API_DOMAIN:?}" "${ADMIN_DOMAIN:?}"
mkdir -p "$STATE"

ids="" details=""
problem() {
  ids="$ids $1"
  details="$details- $2"$'\n'
}

# Redis refuses every write when it is full, and then nobody can sign in or order.
info=$(docker exec "varor-$STAGE-redis-1" redis-cli info memory 2>/dev/null | tr -d '\r')
used=$(sed -n 's/^used_memory:\([0-9]*\)$/\1/p' <<<"$info")
max=$(sed -n 's/^maxmemory:\([0-9]*\)$/\1/p' <<<"$info")
if [ -z "$used" ] || [ -z "$max" ]; then
  problem redis-down "Redis does not answer. Sign-in and orders fail without it."
elif [ "$max" -gt 0 ] && [ $((used * 100 / max)) -ge "$REDIS_LIMIT" ]; then
  problem redis-full "Redis is $((used * 100 / max))% full. At 100% nobody can sign in or order."
fi

disk=$(df -P / | awk 'NR == 2 { sub("%", "", $5); print $5 }')
if [ -z "$disk" ]; then
  problem disk-unknown "The disk could not be checked."
elif [ "$disk" -ge "$DISK_LIMIT" ]; then
  problem disk-full "The server's disk is $disk% full."
fi

# A release restarts these for a moment, so keep asking for about two minutes first.
answers() { curl -fsS -o /dev/null --max-time 10 --retry 7 --retry-delay "${RETRY_DELAY:-15}" --retry-all-errors "$1" 2>/dev/null; }
answers "https://$API_DOMAIN/health" || problem api-down "The app's server (https://$API_DOMAIN) does not answer."
answers "https://$ADMIN_DOMAIN/" || problem console-down "The staff console (https://$ADMIN_DOMAIN) does not answer."
[ "$(docker inspect -f '{{.State.Running}}' "varor-$STAGE-worker-1" 2>/dev/null)" = true ] ||
  problem worker-down "The background worker is not running: photos, refunds and messages wait."

ids=${ids# }
now=$(date +%s)
last="" sent=0
[ -s "$STATE/watch" ] && IFS='|' read -r last sent <"$STATE/watch"
echo "${ids:-all fine} (redis ${used:-?}/${max:-?} bytes, disk ${disk:-?}%)"

if [ "$ids" = "$last" ] && { [ -z "$ids" ] || [ $((now - sent)) -lt "$DAY" ]; }; then exit 0; fi
if [ -z "$ids" ]; then
  subject="Varor $name: all fine again"
  body="Everything the check looks at is back to normal."
else
  subject="Varor $name needs a look"
  body="$details"$'\n'"Ask Claude to check the $name. You get this once a day until it is fixed."
fi
# Remembered only once the email is accepted, so a failed send is tried again in 5 minutes.
aws sns publish --subject "$subject" --message "$body" \
  --topic-arn "arn:aws:sns:${AWS_REGION:-ap-south-1}:${ECR_REPO%%.*}:varor-$STAGE-alerts" >/dev/null &&
  printf '%s|%s\n' "$ids" "$now" >"$STATE/watch"
