#!/usr/bin/env bash
#
# setup.sh — issue-6636 seed. Runs inside the app container before the scenario.
# Idempotent: run-journey.sh starts from a fresh DB + re-syncs exampleCourse each run.
#
# The bug is reached entirely through course content + role, so most of the setup is the
# fixture assessment that ships in the (live-mounted) worktree exampleCourse:
#
#   exampleCourse/courseInstances/SectionA/assessments/groupWork/instructorAssigned/
#     -> a Homework group assessment with studentPermissions.canCreateGroup=false and
#        canJoinGroup=false (instructor pre-assigns groups). An ungrouped viewer therefore
#        hits the dead-end "Please wait for the instructor to assign groups" gate — the
#        exact symptom in the issue. (The existing groupWork/jupyter + groupWork/template
#        assessments cover the self-organizable variant.)
#
# No DB rows to add: the scenario drives the dev admin/instructor through the STUDENT
# route, which is "Student view without access restrictions" (effective student that still
# holds instructor permissions). exampleCourse is synced by run-journey on boot.
set -euo pipefail
echo "setup(issue-6636): exampleCourse fixture is live-mounted; nothing else to seed."
echo "setup(issue-6636): done"
