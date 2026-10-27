#!/usr/bin/env bash
# Stop the isolated wzhoulab HUB development instance. Data in .dev/ is kept.
set -euo pipefail

source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
require_docker

compose down
echo "Development containers stopped; .dev/ data was preserved."
