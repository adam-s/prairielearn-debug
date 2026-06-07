#!/usr/bin/env bash
#
# setup.sh — seed the issue's broken state. Runs inside the app container
# before the scenario (mounted at /workspace/journey/setup.sh). Idempotent:
# run-journey.sh starts from a fresh DB every time.
#
set -euo pipefail
echo "setup: seeding test data…"

# issue-5551 is a pure logic bug in the @prairielearn/postgres query wrapper
# (paramsToArray in packages/postgres/src/pool.ts). It needs NO seeded course,
# user, or assessment — the failure is exhibited at the slice/unit layer:
#   - journeys/issue-5551/slice-probe.mjs   (isolated paramsToArray, no DB)
#   - packages/postgres/src/pool.test.ts    (PL's own vitest, real DB pool)
# So there is nothing to seed here. Kept idempotent + no-op on purpose.

echo "setup: done (no DB seed needed — slice/unit-layer bug)"
