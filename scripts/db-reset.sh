#!/usr/bin/env bash
#
# db-reset.sh — golden-template state reset for the warm container.
#
# First call snapshots a golden DB from the seeded app DB; later calls reset the
# app DB from golden. Postgres file-copies a template, so the SQL is fast — but
# (validated empirically) PL's pg pool does NOT survive having its connections
# killed: it crashes with a FATAL 57P01 and nodemon waits. So we deliberately
# kill the connections, swap the DB, then **restart the PL app** (touch a watched
# file → nodemon reloads) and wait for /pl to come back. Reset ≈ app restart (~15s),
# far faster than a cold rebuild.
#
# Usage: ./scripts/db-reset.sh [journey-id]     (default: debug)
#
set -euo pipefail

JOURNEY_ID="${1:-debug}"
C="pl-${JOURNEY_ID}"
SUF="$(printf '%s' "$JOURNEY_ID" | tr '[:upper:]' '[:lower:]' | sed 's/[^a-z0-9_]/_/g' | cut -c1-50)"
DB="prairielearn_${SUF}"
GOLDEN="${DB}_golden"

docker ps --format '{{.Names}}' | grep -qx "$C" || { echo "error: container $C not running" >&2; exit 1; }

q()    { docker exec -i "$C" psql -U postgres -tAc "$1"; }                       # query, quiet
sql()  { docker exec -i "$C" psql -U postgres -v ON_ERROR_STOP=1 -c "$1"; }      # statement, errors surface

if [ "$(q "SELECT 1 FROM pg_database WHERE datname='$GOLDEN'")" != "1" ]; then
  echo "snapshot: creating golden '$GOLDEN' from seeded '$DB'…"
  # block reconnects, kill PL's conns, copy to golden, re-open
  sql "ALTER DATABASE $DB WITH ALLOW_CONNECTIONS false"
  q   "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname='$DB' AND pid<>pg_backend_pid()" >/dev/null
  sql "CREATE DATABASE $GOLDEN TEMPLATE $DB"
  sql "ALTER DATABASE $DB WITH ALLOW_CONNECTIONS true"
  echo "✓ golden snapshot created"
else
  echo "reset: recreating '$DB' from golden '$GOLDEN'…"
  # WITH (FORCE) terminates connections and drops atomically (PG13+)
  sql "DROP DATABASE $DB WITH (FORCE)"
  sql "CREATE DATABASE $DB TEMPLATE $GOLDEN"
  echo "✓ db reset from golden"
fi

docker exec "$C" sh -lc "redis-cli FLUSHALL >/dev/null 2>&1 || true"

# PL crashed when its connections were killed — restart the app and wait.
echo -n "restarting PL app (nodemon) "
docker exec "$C" sh -lc "touch /PrairieLearn/apps/prairielearn/src/server.ts"
# nodemon recompile after a DB swap can take well over 30s (cold TS recompile);
# wait generously (matching the boot wait) and only fail if it truly never returns.
for _ in $(seq 1 120); do
  if docker exec "$C" sh -lc "curl -sf http://localhost:3000/pl >/dev/null 2>&1"; then
    echo "— ready"; exit 0
  fi
  echo -n "."; sleep 2
done
echo "— TIMEOUT (check: docker logs $C)" >&2
exit 1
