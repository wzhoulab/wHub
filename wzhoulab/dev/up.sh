#!/usr/bin/env bash
# Start the isolated wzhoulab HUB development instance.
set -euo pipefail

source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
require_docker
require_initialized

compose up -d --wait --wait-timeout 180

cat <<'EOF'
wzhoulab HUB development instance is up:
  https://elab.localhost:3148
EOF
