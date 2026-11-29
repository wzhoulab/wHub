#!/usr/bin/env bash
# Read-only smoke test for the isolated wHub development instance.
# Checks startup, demo login, branding and the two core entry points.
set -euo pipefail

source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
require_docker

BASE="https://elab.localhost:3148"
CURL=(curl -k -sS --resolve elab.localhost:3148:127.0.0.1)
TMP="$DEV_ROOT/tmp/smoke.$$"
mkdir -p "$TMP"
trap 'rm -rf "$TMP"' EXIT

pass() { printf 'PASS  %s\n' "$*"; }
fail() { printf 'FAIL  %s\n' "$*" >&2; exit 1; }

# 1. Container health.
status="$(docker inspect -f '{{.State.Health.Status}}' "$WEB_CONTAINER" 2>/dev/null || true)"
[[ "$status" == "healthy" ]] || fail "$WEB_CONTAINER is not healthy (status: ${status:-missing})"
pass "web container healthy"

# 2. Login page and CSRF token.
code="$("${CURL[@]}" -c "$TMP/cookies" -o "$TMP/login.html" -w '%{http_code}' "$BASE/login.php")"
[[ "$code" == "200" ]] || fail "login page returned HTTP $code"
csrf="$(sed -n "s/.*name='csrf' value='\([^']*\)'.*/\1/p" "$TMP/login.html" | head -1)"
[[ -n "$csrf" ]] || fail "no CSRF token in login page"
pass "login page 200 with CSRF token"

# 3. Demo login (fake db:populate account).
final="$("${CURL[@]}" -b "$TMP/cookies" -c "$TMP/cookies" -L \
  -o "$TMP/dashboard.html" -w '%{url_effective}' \
  --data-urlencode 'email=toto@yopmail.com' \
  --data-urlencode 'password=totototototo' \
  --data-urlencode "csrf=$csrf" \
  --data-urlencode 'auth_type=local' \
  --data-urlencode 'Submit=Login' \
  "$BASE/app/controllers/LoginController.php")"
[[ "$final" == *"/dashboard.php" ]] || fail "login did not reach dashboard (ended at $final)"
grep -qi 'experiments' "$TMP/dashboard.html" || fail "dashboard does not look like eLabFTW"
pass "demo login reaches dashboard"

# 3b. Stage 3C Home sections use real activity data and the Lucide history icon.
grep -q 'Recent views' "$TMP/dashboard.html" || fail "Home is missing the Recent views section"
grep -q 'Recently used resources' "$TMP/dashboard.html" || fail "Home is missing the Recently used resources section"
grep -q 'hub-icon-history' "$TMP/dashboard.html" || fail "Home is missing the Lucide history icon"
grep -q 'recentViewsModal' "$TMP/dashboard.html" || fail "Home is missing the View all modal"
pass "Home shows Stage 3C activity sections and icons"

# 4. Core entry points. These are GETs only; no records are created.
code="$("${CURL[@]}" -b "$TMP/cookies" -o "$TMP/experiments.html" -w '%{http_code}' "$BASE/experiments.php")"
[[ "$code" == "200" ]] || fail "experiments.php returned HTTP $code"
grep -qi 'experiments' "$TMP/experiments.html" || fail "experiments page has no experiment UI"
pass "experiments entry point 200"

code="$("${CURL[@]}" -b "$TMP/cookies" -o "$TMP/resources.html" -w '%{http_code}' "$BASE/resources.php")"
[[ "$code" == "200" ]] || fail "resources.php returned HTTP $code"
grep -qiE 'resources|plasmid|primer' "$TMP/resources.html" || fail "resources page has no resource UI"
pass "resources entry point 200"

# 5. Header logo bytes served by the branding endpoint.
"${CURL[@]}" -o "$TMP/logo.png" "$BASE/api/v2/instance/branding/1?format=binary"
expected="$(sha256sum "$ROOT/wzhoulab/branding/logo-header.png" | cut -d' ' -f1)"
actual="$(sha256sum "$TMP/logo.png" | cut -d' ' -f1)"
[[ "$actual" == "$expected" ]] || fail "served logo hash mismatch ($actual != $expected)"
pass "branding endpoint serves the wzhoulab logo byte-for-byte"

# 6. Compiled stylesheet contains both recovered colour overrides and the
# Stage 2B UI stack (Lato + self-hosted Noto Sans SC).
"${CURL[@]}" -o "$TMP/main.css" "$BASE/assets/main.min.css"
grep -Eq -- '--nav-bg: ?#4d4c4c' "$TMP/main.css" || fail "navbar colour missing from served CSS"
grep -Eq -- '--mainbackground: ?#f4f3ee' "$TMP/main.css" || fail "page background missing from served CSS"
grep -q 'Noto Sans SC' "$TMP/main.css" || fail "Noto Sans SC font stack missing from served CSS"
grep -q 'Lato' "$TMP/main.css" || fail "Lato UI font missing from served CSS"
pass "served CSS contains wzhoulab colours and Lato/Noto Sans SC font stack"

echo "All smoke checks passed."
