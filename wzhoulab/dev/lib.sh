#!/usr/bin/env bash
# Shared configuration for the wzhoulab HUB development environment.
# Source this file; do not execute it directly.

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
DEV_ROOT="$ROOT/.dev"
COMPOSE_PROJECT="wzhoulab-hub-dev"
WEB_CONTAINER="wzhoulab-hub-dev-web"
MYSQL_CONTAINER="wzhoulab-hub-dev-mysql"

export WZHOULAB_DEV_ROOT="$DEV_ROOT"
export WORKER_UID="${WORKER_UID:-$(id -u)}"
export WORKER_GID="${WORKER_GID:-$(id -g)}"

# Keep Docker CLI/buildx state inside the checkout. The DSH workspace sandbox
# makes $HOME read-only, and this also keeps the dev toolchain self-contained.
export DOCKER_CONFIG="$DEV_ROOT/docker-config"
mkdir -p "$DEV_ROOT" "$DOCKER_CONFIG"

# All commands go through this function so the project name and both compose
# files can never be forgotten. The live instance uses project "elabftw".
compose() {
  docker compose \
    -p "$COMPOSE_PROJECT" \
    -f "$ROOT/containers/elabdev/docker-compose.yml" \
    -f "$ROOT/wzhoulab/dev/compose.override.yml" \
    "$@"
}

require_docker() {
  command -v docker >/dev/null 2>&1 || {
    echo "error: docker is not available" >&2
    exit 1
  }
  docker info >/dev/null 2>&1 || {
    echo "error: cannot talk to the Docker daemon" >&2
    exit 1
  }
}

require_initialized() {
  if [[ ! -f "$DEV_ROOT/.initialized" ]]; then
    echo "error: development environment is not initialized; run wzhoulab/dev/init.sh first" >&2
    exit 1
  fi
}
