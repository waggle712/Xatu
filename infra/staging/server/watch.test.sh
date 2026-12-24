#!/usr/bin/env bash
# Tests watch.sh with stand-ins for docker, df, curl and aws. Run: infra/staging/server/watch.test.sh
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
T=$(mktemp -d)
trap 'rm -rf "$T"' EXIT
mkdir "$T/bin" "$T/state"
cat >"$T/bin/docker" <<'S'
#!/usr/bin/env bash
if [ "$1" = exec ]; then
  [ "$REDIS" = down ] && exit 1
  printf 'used_memory:%s\r\nused_memory_human:x\r\nmaxmemory:200\r\nmaxmemory_human:y\r\n' "$REDIS"
else echo "$WORKER"; fi
S
cat >"$T/bin/df" <<'S'
#!/usr/bin/env bash
printf 'Filesystem 1024-blocks Used Available Capacity Mounted on\n/dev/x 100 1 1 %s%% /\n' "$DISK"
S
cat >"$T/bin/curl" <<'S'
#!/usr/bin/env bash
for url; do :; done
[ "$url" != "$DOWN" ]
S
cat >"$T/bin/aws" <<'S'
#!/usr/bin/env bash
[ "$SNS" = down ] && exit 1
printf '%s\n' "$*" >>"$OUT"
S
chmod +x "$T"/bin/*
export OUT="$T/sent" STATE_DIR="$T/state" ECR_REPO=000000000000.dkr.ecr.ap-south-1.amazonaws.com/x
export API_DOMAIN=api.test ADMIN_DOMAIN=admin.test
: >"$OUT"

run() { env PATH="$T/bin:$PATH" REDIS=20 DISK=30 WORKER=true DOWN=none SNS=up "$@" "$here/watch.sh" >/dev/null || true; }
expect() { # what, how many emails so far, text the latest one has
  [ "$(grep -c 'sns publish' "$OUT" || true)" = "$2" ] || { echo "FAIL $1: $(cat "$OUT")"; exit 1; }
  [ -z "${3:-}" ] || awk '/sns publish/ { m = "" } { m = m $0 "\n" } END { printf "%s", m }' "$OUT" | grep -qF -- "$3" || { echo "FAIL $1: no '$3'"; exit 1; }
  echo "ok $1"
}

run; expect "a healthy server sends nothing" 0
run REDIS=149; expect "74% is still fine" 0
run REDIS=150; expect "Redis at 75% is told" 1 "Redis is 75% full"
run REDIS=160; expect "and not every 5 minutes" 1
printf 'redis-full|%s\n' $(($(date +%s) - 86401)) >"$T/state/watch"
run REDIS=160; expect "but again after a day" 2 "Redis is 80% full"
run REDIS=160 DISK=80; expect "a second problem is told at once" 3 "disk is 80% full"
run; expect "and when it is over" 4 "all fine again"
run; expect "once" 4
run DOWN=https://api.test/health; expect "the API not answering" 5 "https://api.test) does not answer"
run DOWN=https://admin.test/; expect "the console not answering" 6 "https://admin.test) does not answer"
run WORKER=false; expect "the worker stopped" 7 "worker is not running"
run REDIS=down SNS=down; expect "an email that could not be sent" 7
run REDIS=down; expect "is sent on the next run" 8 "Redis does not answer"
grep -q 'arn:aws:sns:ap-south-1:000000000000:varor-staging-alerts' "$OUT" || { echo "FAIL topic"; exit 1; }
echo "All passed"
