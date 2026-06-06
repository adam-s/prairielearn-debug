#!/usr/bin/env bash
#
# setup.sh — seed for issue 14680 (unique short name wrongly suffixed when only the
# title collides). The bug lives in the editor's name-uniquing (getUniqueNames),
# reached through the instructor "Add assessment" flow. Editing the example course is
# normally blocked by the example_course guard (both the page's "Add assessment"
# button and the server's assertCanEdit read the same DB flag), so we flip the flag
# to drive the real UI, make the in-container course git committable (the editor
# commits on add), and clean any assessment a prior run created so every run starts
# pristine. Runs inside the app container after the golden-template DB reset.
#
set -euo pipefail
SUF="$(printf '%s' "${CONDUCTOR_WORKSPACE_NAME:-debug}" | tr '[:upper:]' '[:lower:]' | sed 's/[^a-z0-9_]/_/g' | cut -c1-50)"
DB="prairielearn_${SUF}"

echo "setup: flip example_course=false on ${DB} (enables the Add-assessment flow)"
psql -U postgres -d "${DB}" -v ON_ERROR_STOP=1 \
  -c "UPDATE courses SET example_course = false WHERE example_course = true;"

echo "setup: make the example course a git repo (the editor needs git: getCourseCommitHash + commit on add)"
git config --global user.email "debug@harness.local" || true
git config --global user.name "PL Debug Harness" || true
git config --global --add safe.directory /PrairieLearn || true
git config --global --add safe.directory /PrairieLearn/exampleCourse || true

EC=/PrairieLearn/exampleCourse
if [ ! -d "$EC/.git" ]; then
  echo "setup:   git init exampleCourse + tag baseline"
  git -C "$EC" init -q
  git -C "$EC" add -A
  git -C "$EC" commit -q -m "harness baseline" || true
  git -C "$EC" tag -f baseline || true
fi

echo "setup: reset the example course to its pristine baseline (drops any assessment a prior run added)"
git -C "$EC" reset -q --hard baseline || true
git -C "$EC" clean -fdq || true

echo "setup: done"
