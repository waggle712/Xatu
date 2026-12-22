#!/usr/bin/env bash
# Run on the owner's Mac: builds the current commit, pushes it, and deploys it to staging.
set -euo pipefail
: "${AWS_PROFILE:?set AWS_PROFILE}"
export AWS_REGION=ap-south-1 AWS_PAGER=""
cd "$(git rev-parse --show-toplevel)"
[ -z "$(git status --porcelain --untracked-files=no)" ] || { echo "Commit your changes first" >&2; exit 1; }
SHA=$(git rev-parse HEAD); TAG=$(git rev-parse --short=12 HEAD)
git fetch -q origin
[ -n "$(git branch -r --contains "$SHA")" ] || { echo "Push this commit first: the server downloads its files from GitHub" >&2; exit 1; }

out() { aws cloudformation describe-stacks --stack-name xatu-staging --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text; }
REPO=$(out RepositoryUri); SERVER=$(out ServerId)
if ! aws ecr describe-images --repository-name varor-staging --image-ids "imageTag=migrate-$TAG" >/dev/null 2>&1; then
  aws ecr get-login-password | docker login --username AWS --password-stdin "${REPO%%/*}" >/dev/null
  docker build --platform linux/arm64 -f apps/api/Dockerfile --target runtime -t "$REPO:$TAG" .
  docker build --platform linux/arm64 -f apps/api/Dockerfile --target migrate -t "$REPO:migrate-$TAG" .
  aws ecr describe-images --repository-name varor-staging --image-ids "imageTag=$TAG" >/dev/null 2>&1 || docker push -q "$REPO:$TAG"
  docker push -q "$REPO:migrate-$TAG"
fi

script="set -euo pipefail; test -f /etc/varor/ready; set -a; . /etc/varor/server.env; set +a
mkdir -p /opt/varor/$TAG; curl -fsSL https://codeload.github.com/waggle712/Xatu/tar.gz/$SHA | tar xz -C /opt/varor/$TAG --strip-components=3 Xatu-$SHA/infra/staging
curl -fsSL https://truststore.pki.rds.amazonaws.com/ap-south-1/ap-south-1-bundle.pem -o /opt/varor/db-ca.pem
mkdir -p /run/varor; install -m 644 /opt/varor/db-ca.pem /run/varor/db-ca.pem
/opt/varor/$TAG/server/deploy.sh $TAG"
id=$(aws ssm send-command --instance-ids "$SERVER" --document-name AWS-RunShellScript --timeout-seconds 600 \
  --parameters "$(jq -n --arg s "$script" '{commands: ["bash -c " + ($s | @sh)]}')" --query Command.CommandId --output text)
while :; do
  sleep 5
  state=$(aws ssm get-command-invocation --command-id "$id" --instance-id "$SERVER" --query Status --output text 2>/dev/null || echo Pending)
  case $state in Pending | InProgress | Delayed) ;; *) break ;; esac
done
aws ssm get-command-invocation --command-id "$id" --instance-id "$SERVER" --query '[StandardOutputContent,StandardErrorContent]' --output text
[ "$state" = Success ]
