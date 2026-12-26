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
patterns+='|-----BEGIN ([A-Z]+ )?PRIVATE KEY-----[^"'"'"'`]*[A-Za-z0-9+/]{20}' # a key with its body
patterns+='|gh[pousr]_[0-9A-Za-z]{36}|github_pat_[0-9A-Za-z_]{50,}'      # GitHub
patterns+='|AIza[0-9A-Za-z_-]{35}'                                       # Google
patterns+='|EAA[0-9A-Za-z]{80,}|xox[abprs]-[0-9A-Za-z-]{20,}'            # Meta, Slack
patterns+='|(postgres(ql)?|rediss?)://[^:/@ ]+:[^@ ]{12,}@[a-z0-9.-]+\.(amazonaws\.com|com|in|net)' # database with password
patterns+='|"private_key": *"-----BEGIN'                                 # service account file

files='(^|/)\.env(\.[^/]*)?$|\.(jks|keystore|p8|p12|pfx|mobileprovision)$|google-services[^/]*\.json$|GoogleService-Info[^/]*\.plist$|adminsdk[^/]*\.json$|(^|/)private-key\.pem$'

# Made-up keys in tests start with rzp_test_Fake.
bad=0
found=$(git ls-files | grep -E "$files" | grep -vE '\.env\.example$' || true)
if [ -n "$found" ]; then
  echo "These files hold secrets and must not be in the repository:"; echo "$found"; bad=1
fi
found=$(git grep -nIE -e "$patterns" -- ':!infra/ci/scan-secrets*' | grep -v rzp_test_Fake | cut -d: -f1,2 || true)
if [ -n "$found" ]; then
  echo "Looks like a key or password (file:line):"; echo "$found"; bad=1
fi
if [ -n "$base" ]; then
  while read -r sha; do
    if git show --format= --unified=0 "$sha" -- ':!infra/ci/scan-secrets*' | grep -E '^\+' | grep -v rzp_test_Fake | grep -qE -e "$patterns"; then
      echo "Commit ${sha:0:12} adds something that looks like a key or password"; bad=1
    fi
  done < <(git rev-list --no-merges "$base..HEAD")
fi
if [ "$bad" = 1 ]; then
  echo "If it is real, change it at the provider first: this repository is public. Then remove it."
  exit 1
fi
echo "No keys or passwords found"
