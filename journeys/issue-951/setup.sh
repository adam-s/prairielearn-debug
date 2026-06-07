#!/usr/bin/env bash
#
# setup.sh — issue-951.
#
# This is a SYNC bug (course JSON -> DB), reproduced at the smallest sufficient
# layer: PL's OWN sync test, which builds an ephemeral course on disk and syncs it
# into a fresh per-file template DB via `syncCourseData` -> `sync_assessments`. It
# needs NO pre-seeded rows from this script — the test (and helperDb) provision
# everything. The warm container only needs Postgres/Redis up (which the boot does).
#
# Reproduction / regression / red↔green proof all live in:
#   apps/prairielearn/src/tests/sync/assessmentsSync.test.ts
#     it('re-creates an alternative group when its questions are removed and added again')
#
# Run (warm container):
#   PL_HOST_PORT=3011 ./scripts/run-pl-tests.sh --issue 951 \
#     --cmd "vitest run apps/prairielearn/src/tests/sync/assessmentsSync.test.ts \
#            -t 're-creates an alternative group' --hookTimeout=120000" --workdir .
#
set -euo pipefail
echo "setup: no DB seed needed — issue-951 reproduces via PL's own sync vitest (see header)."
echo "setup: done"
</content>
