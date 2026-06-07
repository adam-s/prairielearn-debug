#!/usr/bin/env bash
#
# setup.sh — seed the issue's broken state for issue-4264.
#
# This bug is reproduced at the smallest sufficient layer: a PL vitest that drives
# the real submission HTTP path inside the warm container
# (apps/prairielearn/src/tests/submissionEffectiveUser.test.ts). That test is
# self-seeding via helperServer.before() + getOrCreateUser, so this script only
# documents the seed and (optionally) prepares the journey DB for manual UI repro.
#
# Seed the bug needs (all created by the test itself):
#   - instructor@example.com (id 2) — authenticated (real) course Owner
#   - staff@example.com       (id 3) — effective (emulated) course Editor
#   - submit a `grade` to addNumbers' instructor preview while emulating staff
#   => submissions row records auth_user_id=2 (real); the effective user (3) is
#      dropped because submissions has no user_id column.
#
set -euo pipefail
echo "setup: issue-4264 — submission ownership under effective user"
echo "setup: reproduction is driven by the PL vitest:"
echo "  PL_HOST_PORT=3013 ./scripts/run-pl-tests.sh --issue 4264 \\"
echo "    apps/prairielearn/src/tests/submissionEffectiveUser.test.ts"
echo "setup: done (test self-seeds; no extra DB rows required)"
