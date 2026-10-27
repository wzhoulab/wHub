#!/usr/bin/env bash
# First-time setup for the isolated wzhoulab HUB source development instance.
#
# Mirrors eLabFTW's official containers/elabdev/init.sh, but uses a dedicated
# Compose project, container names, network and project-local data directory
# so it cannot touch the live WSL instance.
set -euo pipefail

source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
require_docker

if [[ -f "$DEV_ROOT/.initialized" ]]; then
  echo "Development environment already initialized."
  echo "Use wzhoulab/dev/up.sh to start it."
  exit 0
fi

mkdir -p "$DEV_ROOT"/{certs,cache,uploads,exports,mysql}
chmod 700 "$DEV_ROOT"
# The MySQL image may already own its data directory after the first start;
# changing its mode then is neither necessary nor permitted for this user.
if [[ -O "$DEV_ROOT/mysql" ]]; then
  chmod 700 "$DEV_ROOT/mysql"
fi

if [[ ! -s "$DEV_ROOT/certs/elab.localhost.pem" ]]; then
  echo "==> Generating local TLS certificate for elab.localhost"
  # mkcert is what upstream recommends. It is optional here: the fallback
  # self-signed certificate serves the same purpose for local verification.
  export CAROOT="$DEV_ROOT/certs/ca"
  if command -v mkcert >/dev/null 2>&1; then
    mkcert \
      -cert-file "$DEV_ROOT/certs/elab.localhost.pem" \
      -key-file "$DEV_ROOT/certs/elab.localhost-key.pem" \
      elab.localhost localhost 127.0.0.1
  else
    openssl req -x509 -newkey rsa:2048 -sha256 -days 825 -nodes \
      -keyout "$DEV_ROOT/certs/elab.localhost-key.pem" \
      -out "$DEV_ROOT/certs/elab.localhost.pem" \
      -subj "/CN=elab.localhost" \
      -addext "subjectAltName=DNS:elab.localhost,DNS:localhost,IP:127.0.0.1"
  fi
  chmod 600 "$DEV_ROOT/certs/elab.localhost-key.pem"
fi

echo "==> Building the development images"
compose build

echo "==> Starting the development containers"
compose up -d --wait --wait-timeout 180

echo "==> Installing PHP and JS dependencies inside the dev container"
docker exec "$WEB_CONTAINER" yarn install
docker exec "$WEB_CONTAINER" yarn buildall:dev
docker exec "$WEB_CONTAINER" composer install

if compose exec -T mysql sh -c \
  'exec mysql -N -B -uelabftw -p"$MYSQL_PASSWORD" elabftw -e "SHOW TABLES LIKE '\''users'\''"' \
  2>/dev/null | grep -q '^users$'; then
  echo "==> Database already initialized; skipping db:populate"
else
  echo "==> Creating the development database with fake data"
  docker exec "$WEB_CONTAINER" bin/init db:populate -y src/tools/populate-config.yml.dist
fi

echo "==> Installing wzhoulab branding"
"$ROOT/wzhoulab/dev/apply-branding.sh"

touch "$DEV_ROOT/.initialized"

cat <<'EOF'

wzhoulab HUB development instance is ready:
  https://elab.localhost:3148
  demo login: toto@yopmail.com / totototototo

The TLS certificate is local/self-signed unless mkcert was already installed,
so the browser will show a certificate warning.

Manage it with:
  wzhoulab/dev/up.sh
  wzhoulab/dev/down.sh
EOF
