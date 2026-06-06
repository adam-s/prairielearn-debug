#!/usr/bin/env bash
#
# pl-entrypoint.sh — our boot override (mounted into the container by
# docker-compose; PL's image is never modified).
#
# PL's own init.sh would migrate into the CONDUCTOR-named DB, but nothing creates
# that DB first. We start the internal services, create the named DB if missing,
# then hand off to PL's real init.sh (which sees Postgres already running and just
# migrates + `make dev`). This is the "override before running" pattern.
#
set -e
cd /PrairieLearn

# Start internal Postgres/Redis/S3 (idempotent — init.sh will no-op these later).
make -s start-support

# Create the workspace DB so migrate-dev has a target (mirrors conductor-setup.sh).
if [ -n "${CONDUCTOR_WORKSPACE_NAME:-}" ]; then
  SUF="$(printf '%s' "$CONDUCTOR_WORKSPACE_NAME" | tr '[:upper:]' '[:lower:]' | sed 's/[^a-z0-9_]/_/g' | cut -c1-50)"
  DB="prairielearn_${SUF}"
  if ! psql -U postgres -tAc "SELECT 1 FROM pg_database WHERE datname='${DB}'" | grep -q 1; then
    echo "[pl-entrypoint] creating workspace database ${DB}"
    createdb -U postgres "${DB}"
  fi
fi

# Rebuild any worktree-mounted workspace packages so the app uses THEIR code.
# packages/*/dist is baked into the image and is NOT hot-reloaded (only apps/* source
# is mounted), so debugging code INSIDE a package needs its dist rebuilt from the
# mounted source BEFORE the app starts. Driven by run-journey --package <name>.
if [ -n "${PL_REBUILD_PACKAGES:-}" ]; then
  for p in $PL_REBUILD_PACKAGES; do
    echo "[pl-entrypoint] rebuilding packages/$p from mounted source…"
    # PL uses pnpm (corepack); fall back to yarn/npm for older checkouts.
    ( cd "/PrairieLearn/packages/$p" && \
      { pnpm run build || yarn build || npm run build; } ) \
      || echo "[pl-entrypoint] packages/$p build FAILED"
  done
fi

# Hand off to PL's supported boot (migrate-dev + make dev, with DEV=true).
exec /PrairieLearn/scripts/init.sh
