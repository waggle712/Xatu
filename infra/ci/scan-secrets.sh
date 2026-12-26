#!/usr/bin/env bash
# Stops keys and passwords from reaching this public repository.
#   infra/ci/scan-secrets.sh            every tracked file
#   infra/ci/scan-secrets.sh <base>     also every line added since <base>, even if removed later
# Prints the place, never the value.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
base=${1:-}

patterns='AKIA[0-9A-Z]{16}|ASIA[0-9A-Z]{16}'                             # AWS keys
patterns+='|rzp_live_[0-9A-Za-z]{10,}|rzp_test_[0-9A-Za-z]{14}'          # Razorpay
patterns+='|-----BEGIN ([A-Z]+ )*PRIVATE KEY-----'                             # any private key
patterns+='|gh[pousr]_[0-9A-Za-z]{36}|github_pat_[0-9A-Za-z_]{50,}'      # GitHub
patterns+='|AIza[0-9A-Za-z_-]{35}'                                       # Google
patterns+='|EAA[0-9A-Za-z]{80,}|xox[abprs]-[0-9A-Za-z-]{20,}'            # Meta, Slack
patterns+='|(postgres(ql)?|rediss?)://[^:/@ ]+:[^@ ]{12,}@[a-z0-9.-]+\.(amazonaws\.com|com|in|net)' # database with password

files='(^|/)\.env(\.[^/]*)?$|\.(jks|keystore|p8|p12|pfx|mobileprovision)$|google-services[^/]*\.json$|GoogleService-Info[^/]*\.plist$|adminsdk[^/]*\.json$|\.(pem|key)$|(^|/)id_(rsa|ed25519|ecdsa|dsa)$'

bad=0
# The app's update certificate is public: every installed app carries it. Only this one path, and
# only while it is a certificate and nothing else.
public='apps/mobile/certs/certificate.pem'
only_certificate() {
  [ "$(git show ":$public" 2>/dev/null | grep -c -- '-----BEGIN ')" = 1 ] &&
    git show ":$public" | head -1 | tr -d '\r' | grep -qx -- '-----BEGIN CERTIFICATE-----'
}
found=$(git ls-files | grep -E "$files" | grep -vE '\.env\.example$' || true)
if only_certificate; then found=$(printf '%s' "$found" | grep -vxF "$public" || true); fi
if [ -n "$found" ]; then
  echo "These files hold secrets and must not be in the repository:"; echo "$found"; bad=1
fi
# Lines that are fine: made-up test keys, and a key's first line quoted with nothing after it.
fine='rzp_test_Fake|secret-scan: made up'
# Bytes, not letters: a file with odd characters in it is searched like any other (-a, LC_ALL=C).
export LC_ALL=C
# grep answers 1 for "nothing found", which is fine; anything above that is a failed search.
search() { grep -a "$@" || [ $? -eq 1 ]; }
found=$(git grep -naE -e "$patterns" -- ':!infra/ci/scan-secrets*' || [ $? -eq 1 ])
found=$(printf '%s' "$found" | search -vE "$fine" | cut -d: -f1,2)
if [ -n "$found" ]; then
  echo "Looks like a key or password (file:line):"; echo "$found"; bad=1
fi
if [ -n "$base" ]; then
  # Step by step and read to the end: a wrong base, a failed command or an early stop must never
  # look like "nothing found".
  commits=$(git rev-list --no-merges "$base..HEAD")
  changes=$(mktemp); trap 'rm -f "$changes"' EXIT
  for sha in $commits; do
    git show --text --format= --unified=0 "$sha" -- ':!infra/ci/scan-secrets*' >"$changes"
    n=$(search -E '^\+' "$changes" | search -vE "$fine" | search -cE -e "$patterns")
    if [ "$n" -gt 0 ]; then
      echo "Commit ${sha:0:12} adds something that looks like a key or password"; bad=1
    fi
  done
fi
if [ "$bad" = 1 ]; then
  echo "If it is real, change it at the provider first: this repository is public. Then remove it."
  exit 1
fi
echo "No keys or passwords found"
