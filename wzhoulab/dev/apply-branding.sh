#!/usr/bin/env bash
# Install the wzhoulab HUB header logo into the development database.
#
# eLabFTW stores branding images in the `branding` table (uploaded through the
# Sysadmin/Admin UI), not in the source tree. The live 6.0.9 instance only
# replaced branding row 1 (the header logo); rows 2-4 are the stock eLabFTW
# light/dark logos and favicon. This script reproduces exactly that state.
#
# Idempotent: safe to run again after a reinstall or db:populate.
set -euo pipefail

source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
require_docker

ASSET="$ROOT/wzhoulab/branding/logo-header.png"
[[ -s "$ASSET" ]] || {
  echo "error: missing branding asset: $ASSET" >&2
  exit 1
}

if ! docker inspect -f '{{.State.Running}}' "$MYSQL_CONTAINER" 2>/dev/null | grep -q true; then
  echo "error: $MYSQL_CONTAINER is not running" >&2
  exit 1
fi

echo "==> Writing wzhoulab header logo into branding row 1"
payload="$(base64 -w0 "$ASSET")"
docker exec -i "$MYSQL_CONTAINER" sh -c \
  'export MYSQL_PWD="$MYSQL_PASSWORD"; exec mysql -uelabftw elabftw' <<SQL
SET @payload = FROM_BASE64('${payload}');
INSERT INTO branding (id, content_type, data, filesize)
VALUES (1, 'image/png', @payload, LENGTH(@payload))
ON DUPLICATE KEY UPDATE
  content_type = VALUES(content_type),
  data = VALUES(data),
  filesize = VALUES(filesize),
  modified_at = CURRENT_TIMESTAMP;
SQL

expected="$(sha256sum "$ASSET" | cut -d' ' -f1)"
actual="$(
  docker exec "$MYSQL_CONTAINER" sh -c \
    'export MYSQL_PWD="$MYSQL_PASSWORD"; exec mysql -N -B -uelabftw elabftw -e "SELECT SHA2(data, 256) FROM branding WHERE id = 1"'
)"

if [[ "$actual" != "$expected" ]]; then
  echo "error: branding row 1 hash mismatch" >&2
  echo "  expected: $expected" >&2
  echo "  actual:   $actual" >&2
  exit 1
fi

echo "Branding applied and verified (sha256 $actual)."
