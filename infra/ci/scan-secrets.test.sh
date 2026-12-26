#!/usr/bin/env bash
# Tests scan-secrets.sh in a throwaway repository. Run: infra/ci/scan-secrets.test.sh
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
T=$(mktemp -d)
trap 'rm -rf "$T"' EXIT
cd "$T"
git init -q . && git config user.email t@example.com && git config user.name t
commit() { git add -Af . && git commit -qm x; }
expect() { # expect <pass|fail> <what> [base]
  local got=pass out
  out=$("$here/scan-secrets.sh" ${3:-} 2>&1) || got=fail
  [ "$got" = "$1" ] || { echo "FAIL: $2 should $1"; echo "$out"; exit 1; }
  # The value itself must never be printed.
  ! grep -q "$KEY" <<<"$out" || { echo "FAIL: $2 printed the key"; exit 1; }
  echo "ok: $2"
}
KEY="AKIA$(printf 'A%.0s' {1..16})"
echo "hello" >a.txt; echo "PORT=1" >.env.example; commit; first=$(git rev-parse HEAD)
expect pass "a clean repository"
echo "key = $KEY" >b.txt; commit
expect fail "an AWS key"
git rm -q b.txt; commit
expect pass "after it is removed"
expect fail "a key added and removed again in the same branch" "$first"
{ echo "-----BEGIN RSA PRIVATE KEY-----"; echo "MIIEowIBAAKCAQEA"; echo "-----END RSA PRIVATE KEY-----"; } >k.txt; commit
expect fail "a private key over several lines"
git rm -q k.txt; echo x >server.pem; commit
expect fail "a .pem file"
git rm -q server.pem; commit
cert() { echo "-----BEGIN CERTIFICATE-----"; echo "MIIB"; echo "-----END CERTIFICATE-----"; }
mkdir -p apps/mobile/certs; cert >apps/mobile/certs/certificate.pem; commit
expect pass "the app's public update certificate"
cert | sed $'s/$/\r/' >apps/mobile/certs/certificate.pem; commit
expect pass "the same with Windows line ends, as the Expo tool writes it"
cert >other.pem; commit
expect fail "a certificate anywhere else"
git rm -q other.pem
{ cert; echo "-----BEGIN PRIVATE KEY-----"; echo "MIIE"; echo "-----END PRIVATE KEY-----"; } >apps/mobile/certs/certificate.pem; commit
expect fail "a private key inside the certificate file"
echo "MIIEowIBAAKCAQEA" >apps/mobile/certs/certificate.pem; commit
expect fail "anything else in the certificate file"
git rm -q apps/mobile/certs/certificate.pem; commit; before=$(git rev-parse HEAD)
{ echo "$KEY"; seq 1 200000; } >big.txt; commit; git rm -q big.txt; commit
expect fail "a key at the top of a very large commit" "$before"
before=$(git rev-parse HEAD)
printf 'caf\351 \000\377\n%s\n' "$KEY" >odd.txt; commit
expect fail "a key after characters that are not text"
git rm -q odd.txt; commit
expect fail "the same, already removed again" "$before"
if "$here/scan-secrets.sh" no-such-commit >/dev/null 2>&1; then echo "FAIL: a wrong base must not pass"; exit 1; fi
echo "ok: a wrong base stops the check"
echo "A=1" >.env; commit
expect fail "a .env file"
git rm -q .env; echo '{}' >google-services.json; commit
expect fail "a Firebase app file"
git rm -q google-services.json; echo 'url: postgresql://u:p@localhost:5432/x' >c.txt; commit
expect pass "a laptop database address"
