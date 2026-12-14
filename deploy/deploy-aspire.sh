#!/usr/bin/env bash
# Build and (re)start Strengths Atlas under rootless Podman on asus-aspire.
set -euo pipefail
HOST=${1:-asus-aspire}
cd "$(dirname "$0")/.."
rsync -az --delete --exclude-from=.containerignore --exclude=.env ./ "$HOST:strengths-atlas/src/"
rsync -az --chmod=600 .env "$HOST:strengths-atlas/.env"
rsync -az deploy/strengths-atlas.container "$HOST:.config/containers/systemd/"
ssh "$HOST" 'set -e
  podman build -t localhost/strengths-atlas:latest ~/strengths-atlas/src
  systemctl --user daemon-reload
  systemctl --user restart strengths-atlas.service
  sleep 2; systemctl --user --no-pager status strengths-atlas.service | head -5'
