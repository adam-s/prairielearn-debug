#!/usr/bin/env bash
#
# setup.sh — seed the issue's broken state. Runs inside the app container before
# the scenario. Idempotent: run-journey.sh starts from a fresh golden DB each run.
#
# issue-10447 (Inconsistent headings) — the heading defect lives in a pure render
# function (InstructorGradingJob), so the primary reproduction is a co-located
# component test (apps/.../instructorGradingJob/instructorGradingJob.test.ts) that
# renders the component and parses its heading outline — no DB state needed:
#   ./scripts/run-pl-tests.sh --issue 10447 \
#       apps/prairielearn/src/pages/instructorGradingJob/instructorGradingJob.test.ts
#
# For the live before/after SCREENSHOTS, the grading-job route only serves External
# grading jobs (the SQL filters `grading_method = 'External'`), which need a grader
# host this stack lacks. The orchestration (journeys/issue-10447/run-grading-job-shot.sh)
# opens that gated path AT RUNTIME — after grading an internal demo question (which
# creates a grading job), it flips the job to External + sets S3 keys so the route
# renders it. The heading bug lives in the render logic the path reaches, not the gate.
#
# Nothing extra to seed here: the bundled exampleCourse (loaded into the golden
# baseline) already provides the internal-graded question the scenario submits.
set -euo pipefail
echo "setup: nothing extra to seed (component-render layer; gate opened at runtime)"
echo "setup: done"
