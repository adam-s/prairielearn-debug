#!/usr/bin/env bash
#
# setup.sh — seed the issue-9806 broken state. Runs inside the app container
# before the scenario. Idempotent (run-journey starts from a fresh DB each run).
#
# The blank-submission-panel repro needs the testCourse question
#   testCourse/questions/fileEditorNoPreview        (pl-file-editor, NO submission preview)
# inside the assessment
#   Sp15/assessments/hw-fileEditorSubmissionPanel    (title contains "issue 9806")
# Both live in the live-mounted worktree testCourse and are synced into the running
# stack by `load-course.sh --path /PrairieLearn/testCourse` (driven from the host in the
# journey flow — run-journey loads exampleCourse by default, so we add testCourse).
#
set -euo pipefail
echo "setup: issue-9806 — fileEditorNoPreview question + hw-fileEditorSubmissionPanel assessment"
echo "setup: (testCourse synced via load-course.sh --path /PrairieLearn/testCourse)"
echo "setup: done"
