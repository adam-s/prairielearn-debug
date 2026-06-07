#!/usr/bin/env bash
#
# setup.sh — issue-12462 ("Improve messaging for Github link on staff page").
#
# No special seeding is required. The defect is a pure UI/messaging issue on the
# course staff page; it is reproduced (and its resolution proven) by rendering
# the page and opening a staff-access dialog. The default dev boot already loads
# exampleCourse + the dev user (an owner/admin), which is all the scenario needs:
#   - staff page requires has_course_permission_own (Owner) -> the raw dev user
#     (the "admin" persona, no role emulation) has it.
#   - the "Add users" dialog (which carries the GitHub-access message) is
#     available regardless of how many staff exist, so an empty staff list is fine.
#
# Idempotent: run-journey.sh resets from the golden template every run.
set -euo pipefail
echo "setup: seeding test data…"
echo "setup: no extra rows needed for issue-12462 (UI/messaging on the staff page)"
echo "setup: done"
