#!/usr/bin/env bash
#
# setup.sh — seed the issue-2491 reproduction state.
#
# The reproduction needs an Exam whose access rule combines password + time
# limit + showClosedAssessment:false. Two fixtures support this:
#
#   1. testCourse/.../exam6-passwordShowClosed  — synced by PL's own vitest
#      (helperServer.before syncs testCourse from disk). The mounted source set
#      excludes testCourse, so this is also `docker cp`-ed into the container's
#      baked testCourse for the warm stack:
#
#        docker exec pl-issue-2491 mkdir -p \
#          /PrairieLearn/testCourse/courseInstances/Sp15/assessments/exam6-passwordShowClosed
#        docker cp <worktree>/testCourse/.../exam6-passwordShowClosed/infoAssessment.json \
#          pl-issue-2491:/PrairieLearn/testCourse/.../exam6-passwordShowClosed/infoAssessment.json
#
#   2. exampleCourse/.../examPwShowClosed (set "Collection", question
#      demo/calculation) — for the browser/HTML capture against the warm app:
#
#        docker cp /tmp/prairielearn-debug/issue-2491/examPwShowClosed.json \
#          pl-issue-2491:/PrairieLearn/exampleCourse/courseInstances/SectionA/assessments/examPwShowClosed/infoAssessment.json
#        ./scripts/load-course.sh --journey issue-2491 --path /PrairieLearn/exampleCourse
#
set -euo pipefail
echo "setup: fixtures are course-content JSON (see comments above); no DB seeding needed"
echo "setup: done"
