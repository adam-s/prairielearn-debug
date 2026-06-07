#!/usr/bin/env bash
#
# setup.sh — issue-1987 (sync-correctness: deleting a question referenced by an
# assessment). No external DB seeding is required: the reproduction is at the SYNC
# layer and is fully self-contained in PL's own sync test, which writes a temporary
# course to disk, syncs it, deletes the question's directory, and re-syncs — exactly
# the reported flow. See journeys/issue-1987/scenario.ts.
#
# The empirical reproduction (run inside the warm container):
#   PL_HOST_PORT=3013 ./scripts/run-pl-tests.sh --issue 1987 \
#     apps/prairielearn/src/tests/sync/assessmentsSync.test.ts
#
# The added regression test models the issue exactly:
#   1. course has question `test`; assessment references it -> sync clean, link created
#   2. delete `test` from the course (its directory) -> re-sync
#   3. assert: assessment gets a per-assessment sync error naming the missing QID
#   4. remove the dead reference from the assessment -> re-sync
#   5. assert: error clears and the dangling assessment_questions link is soft-deleted
#
set -euo pipefail
echo "setup: issue-1987 is reproduced at the sync layer (vitest); no DB seeding needed."
echo "setup: done"
