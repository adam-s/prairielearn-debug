#!/usr/bin/env bash
#
# setup.sh — seed the issue's broken state.
#
# issue-4982 needs no extra DB seeding here: the bug is in CSV *content*
# generation, and the smallest layer that exhibits it is PL's own vitest suite
# (apps/prairielearn/src/tests/instructorAssessmentDownloads.test.ts). The
# regression block "12b" seeds the broken state in-process — it submits/uses the
# exampleCourse exam, then injects a `_files` payload into the existing
# submission via SQL UPDATE to simulate a file-upload answer, and downloads the
# submission CSVs + *_files.zip archives. So reproduction/verification runs via
# run-pl-tests.sh, not the browser scenario.
#
set -euo pipefail
echo "setup: no extra seeding required (bug reproduced via PL's own vitest)."
echo "setup: done"
