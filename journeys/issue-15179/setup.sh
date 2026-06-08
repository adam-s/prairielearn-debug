#!/usr/bin/env bash
#
# setup.sh — issue-15179 is a TASK (add JSONSchema field limits), not a bug.
# There is no broken state to seed: the proof is PL's own vitest schema/sync
# tests run in the warm container via run-pl-tests.sh, plus the bundled
# exampleCourse syncing under the new bounds (exercised by the sync test suite,
# which loads exampleCourse). run-journey boots a fresh DB + exampleCourse, which
# is all this task needs.
#
set -euo pipefail
echo "setup: issue-15179 is a TASK; no extra seed needed (exampleCourse loads on boot)."
echo "setup: done"
