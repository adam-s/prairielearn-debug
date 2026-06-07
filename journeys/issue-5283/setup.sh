#!/usr/bin/env bash
#
# setup.sh — seed the issue's broken state. Runs inside the app container
# before the scenario (mounted at /workspace/journey/setup.sh). Idempotent:
# run-journey.sh starts from a fresh DB every time.
#
set -euo pipefail
echo "setup: seeding test data…"

# Issue 5283 needs NO special DB seeding. The bug is triggered purely by adding a
# staff UID that resolves to no known user (a truncated/mis-formatted UID, or a
# UID that has never logged in). The default dev boot loads exampleCourse with the
# dev user as course Owner, which is enough to reach the staff page and submit the
# "Add users" form. The scenario submits `truncated_staff` (no domain) — guaranteed
# to be an unknown user — and checks whether the UI warns about it.

echo "setup: done"
