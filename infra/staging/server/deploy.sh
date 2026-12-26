#!/usr/bin/env bash
# Runs on the server: deploy.sh <image tag>. Migrates, starts the new version, and goes back to
# the previous one if it is not healthy. Migrations are expand-only, so the old version still works.
set -euo pipefail
TAG=${1:?image tag}
cd "$(dirname "$0")/.."
STATE=${STATE_DIR:-/var/lib/varor}
export ENV_DIR=${ENV_DIR:-/run/varor}
: "${ECR_REPO:?}"
mkdir -p "$STATE"
# server.env names the stage; a server without it is the test server.
export STAGE=${STAGE:-staging}
if [ "$STAGE" = production ]; then
  export ALLOW_FAKE_KYC=false VERIFICATION_PROVIDER=manual
else
  export ALLOW_FAKE_KYC=true VERIFICATION_PROVIDER=fake
fi

[ -n "${SKIP_FETCH:-}" ] || server/fetch-env.sh
set -a; . "$ENV_DIR/site.env"; set +a
export SITE_DOMAINS="$API_DOMAIN${WEB_DOMAIN:+, $WEB_DOMAIN, www.$WEB_DOMAIN}"
compose() { API_IMAGE="$ECR_REPO:$1" MIGRATE_IMAGE="$ECR_REPO:migrate-$1" ADMIN_IMAGE="$ECR_REPO:admin-$1" docker compose "${@:2}"; }

if [ -z "${SKIP_PULL:-}" ]; then
  aws ecr get-login-password | docker login --username AWS --password-stdin "${ECR_REPO%%/*}" >/dev/null 2>&1
  compose "$TAG" --profile tools pull -q
fi

echo "Migrating"
compose "$TAG" run --rm migrate

# The API signs in as a user that cannot change the schema or rewrite the ledger.
docker run --rm -i --env-file "$ENV_DIR/owner.env" -v "$ENV_DIR/db-ca.pem:/certs/db-ca.pem:ro" ${DB_NETWORK:+--network "$DB_NETWORK"} postgres:16-alpine \
  sh -c 'psql -qv ON_ERROR_STOP=1 -v pw="$APP_DB_PASSWORD"' <<'SQL'
SELECT 'CREATE ROLE xatu_api LOGIN IN ROLE xatu_app'
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'xatu_api') \gexec
ALTER ROLE xatu_api PASSWORD :'pw';
SQL

healthy() {
  for _ in $(seq 1 45); do
    [ "$(docker inspect -f '{{.State.Health.Status}}' "$(compose "$1" ps -q api)" 2>/dev/null)" = healthy ] &&
      [ "$(docker inspect -f '{{.State.Health.Status}}' "$(compose "$1" ps -q admin)" 2>/dev/null)" = healthy ] &&
      [ "$(docker inspect -f '{{.State.Running}} {{.RestartCount}}' "$(compose "$1" ps -q worker)" 2>/dev/null)" = "true 0" ] &&
      return 0
    sleep 2
  done
  return 1
}

# The 5-minute check that emails the owner (watch.sh). Kept apart from the app's version: it stays
# even when a release goes back.
install_watch() {
  install -m 755 server/watch.sh /usr/local/bin/varor-watch
  cat >/etc/systemd/system/varor-watch.service <<EOF
[Unit]
Description=Varor: email the owner when the server needs a look
[Service]
Type=oneshot
EnvironmentFile=/etc/varor/server.env
Environment=API_DOMAIN=$API_DOMAIN ADMIN_DOMAIN=$ADMIN_DOMAIN STATE_DIR=$STATE STAGE=$STAGE
ExecStart=/usr/local/bin/varor-watch
TimeoutStartSec=600
EOF
  cat >/etc/systemd/system/varor-watch.timer <<EOF
[Unit]
Description=Varor: check the server every 5 minutes
[Timer]
OnBootSec=5min
OnUnitInactiveSec=5min
[Install]
WantedBy=timers.target
EOF
  systemctl daemon-reload && systemctl enable --now varor-watch.timer && systemctl start --no-block varor-watch.service
}

echo "Starting $TAG"
if compose "$TAG" up -d --quiet-pull && healthy "$TAG"; then
  previous=$(cat "$STATE/current" 2>/dev/null || true)
  echo "$TAG" >"$STATE/current"
  # Free disk space: only this app's own images, keeping this version and the one before it.
  if [ -z "${SKIP_PULL:-}" ]; then
    docker images "$ECR_REPO" --format '{{.Repository}}:{{.Tag}}' |
      grep -vxF -e "$ECR_REPO:$TAG" -e "$ECR_REPO:migrate-$TAG" -e "$ECR_REPO:admin-$TAG" \
        -e "$ECR_REPO:${previous:-$TAG}" -e "$ECR_REPO:admin-${previous:-$TAG}" |
      xargs -r docker rmi >/dev/null 2>&1 || true
  fi
  # Not on a laptop rehearsal. A check that can't be installed never fails a good release.
  if [ -d /run/systemd/system ] && [ -z "${SKIP_FETCH:-}" ]; then
    install_watch || echo "The 5-minute check was not installed" >&2
  fi
  echo "Live: $TAG"
else
  compose "$TAG" logs --tail 40 api worker admin >&2 || true
  if [ -s "$STATE/current" ]; then
    old=$(cat "$STATE/current")
    echo "Not healthy; going back to $old" >&2
    compose "$old" up -d caddy api worker redis
    # Apart from the rest: versions before the staff console have no image for it.
    compose "$old" up -d admin || true
  fi
  exit 1
fi
