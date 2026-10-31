#!/usr/bin/env bash
# Start the isolated wHub development instance.
set -euo pipefail

source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
require_docker
require_initialized

compose up -d --wait --wait-timeout 180

cat <<'EOF'
wHub development instance is up:
  https://elab.localhost:3148
EOF
