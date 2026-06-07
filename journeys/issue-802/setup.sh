#!/usr/bin/env bash
#
# setup.sh — seed the issue-802 reproduction state.
#
# This journey reproduces the bug at two layers; neither needs extra DB seeding
# in setup.sh, because each builds its own course/assessment:
#
#   1. PL's own vitest regression test
#      apps/prairielearn/src/tests/singleVariantFlip.test.ts
#      uses the fixture course apps/prairielearn/src/tests/singleVariantCourse/
#      (a Homework with a singleVariant:false "add two numbers" question). It
#      starts a server with helperServer, submits the correct answer, flips the
#      question's info.json to singleVariant:true, re-syncs, and reloads.
#
#   2. The browser scenario (scenario.ts) drives the SAME flow against the warm
#      stack using a Homework + question that live in the worktree exampleCourse
#      (issue802HW / issue802AddNumbers). The scenario itself flips info.json and
#      re-syncs via scripts/load-course.sh between screenshots, so all the setup
#      it needs is the synced exampleCourse (already loaded by run-journey).
#
# Nothing else to seed here.
set -euo pipefail
echo "setup: no extra seeding needed — the test/scenario build their own state."
echo "setup: done"
