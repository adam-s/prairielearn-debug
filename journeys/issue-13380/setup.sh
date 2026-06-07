#!/usr/bin/env bash
#
# setup.sh — issue #13380 "Improve reliability when git push fails".
#
# The bug lives at the editor/lib layer (Editor.executeWithServerJob and the
# edit-failure rendering), so the SMALLEST SUFFICIENT layer that exhibits it is
# PrairieLearn's own vitest harness, NOT a full browser journey. The reproduction
# is therefore the regression test, which builds its own git-remote fixture
# (createCourseRepoFixture) and emulates a push failure with a push-rejecting
# `pre-receive` hook — no extra DB seeding is required here.
#
# Reproduce empirically (warm container, capped workers):
#
#   PL_HOST_PORT=3013 ./scripts/run-pl-tests.sh --issue 13380 \
#     --cmd 'node_modules/.bin/vitest run \
#       apps/prairielearn/src/tests/pushFailure.test.ts \
#       apps/prairielearn/src/tests/pushFailureRender.test.ts \
#       --maxWorkers=1 --no-file-parallelism' --workdir .
#
# Base (no fix): pushFailure → RED (outcome=save_failed, pushFailed=undefined).
# With fix:      pushFailure → GREEN (outcome=push_failed, local==remote==DB).
#
set -euo pipefail
echo "setup: nothing to seed — reproduction is test-driven (see comment above)."
echo "setup: done"
