#!/usr/bin/env bash
# Point-in-time restore, the way RDS does it: copy the last base backup, replay the WAL archive
# up to RESTORE_TARGET_TIME, then open the database for writes. Local pre-launch stack only.
set -euo pipefail
: "${RESTORE_TARGET_TIME:?set RESTORE_TARGET_TIME (e.g. 2026-12-14 10:00:00+00)}"
rm -rf "$PGDATA"
mkdir -p "$PGDATA"
cp -a /backups/base/. "$PGDATA/"
chown -R postgres:postgres "$PGDATA"
chmod 700 "$PGDATA"
touch "$PGDATA/recovery.signal"
exec gosu postgres postgres -D "$PGDATA" \
  -c archive_mode=off \
  -c "restore_command=cp /archive/%f %p" \
  -c "recovery_target_time=${RESTORE_TARGET_TIME}" \
  -c recovery_target_action=promote
