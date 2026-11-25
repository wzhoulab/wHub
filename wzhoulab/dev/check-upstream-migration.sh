#!/usr/bin/env bash
# Guard before importing any upstream eLabFTW schema 225-228 migration.
# wHub uses those numbers for Projects / users activity / personal plans /
# project members, so upstream files with the same numbers are NOT applied here.
set -eu

CONTAINER="${WHUB_DEV_DB_CONTAINER:-wzhoulab-hub-dev-mysql}"

schema=$(docker exec "$CONTAINER" sh -c \
  'mysql -u"$MYSQL_USER" -p"$MYSQL_PASSWORD" -D"$MYSQL_DATABASE" -N -e "SELECT conf_value FROM config WHERE conf_name=\"schema\""' 2>/dev/null | tr -d '[:space:]')

if [ -z "$schema" ]; then
  echo "STOP: could not read the wHub schema number from $CONTAINER." >&2
  exit 2
fi

if [ "$schema" -lt 225 ]; then
  echo "Schema $schema predates the wHub 225-228 lineage; review the migration plan manually." >&2
  exit 2
fi

markers=$(docker exec "$CONTAINER" sh -c \
  'mysql -u"$MYSQL_USER" -p"$MYSQL_PASSWORD" -D"$MYSQL_DATABASE" -N -e "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name IN (\"projects\",\"users_activity\",\"personal_plans\",\"project_members\")"' 2>/dev/null | tr -d '[:space:]')

if [ "$markers" != "4" ]; then
  echo "STOP: wHub lineage markers are incomplete; do not apply upstream 225-228 blindly." >&2
  exit 2
fi

cat >&2 <<'EOF'
STOP: this database is on the wHub 225-233 schema lineage.

wHub 225-228 = Projects, users activity, personal plans, project members.
Upstream eLabFTW 225-228 = webhooks, category colours, recurring events,
step/upload groups. The numbers collide, but the changes are unrelated.

Do NOT run an upstream db:update or paste upstream schema225-228.sql here.
Do NOT renumber applied migrations. Define an explicit forward-upgrade plan
on a copy of this data first; see wzhoulab/docs/05-upstream-migrations.md.
EOF
exit 2
