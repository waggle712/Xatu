#!/usr/bin/env bash
# Run on the owner's Mac: releases the current commit to the LIVE site. Only a commit that is on
# main goes live, and the owner types the word, so a test release can never land here by mistake.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
git fetch -q origin main
git merge-base --is-ancestor HEAD origin/main || { echo "This commit is not on main" >&2; exit 1; }
if [ "${CONFIRM:-}" != live ]; then
  read -r -p "Release $(git rev-parse --short HEAD) to the LIVE site? Type live: " answer
  [ "$answer" = live ] || { echo "Stopped"; exit 1; }
fi
STAGE=production exec infra/staging/release.sh
