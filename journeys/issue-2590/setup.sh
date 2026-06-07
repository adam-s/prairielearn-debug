#!/usr/bin/env bash
#
# setup.sh — issue-2590 needs no extra seeding.
#
# The bug reproduces with the bundled exampleCourse question `element/checkbox`,
# Part 1 (`group_ans_original`): a default <pl-checkbox> with no min/max-select and
# no detailed-help-text. run-journey.sh bakes exampleCourse into the baseline on the
# first boot, so the fixture is already present after a golden reset.
#
set -euo pipefail
echo "setup: issue-2590 uses the built-in exampleCourse element/checkbox question; nothing to seed."
echo "setup: done"
