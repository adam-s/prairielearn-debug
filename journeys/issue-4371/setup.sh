#!/usr/bin/env bash
#
# setup.sh — seed the issue's broken state. Runs inside the app container
# before the scenario (mounted at /workspace/journey/setup.sh). Idempotent:
# run-journey.sh starts from a fresh DB every time.
#
set -euo pipefail
echo "setup: seeding test data…"

# This is a pure client-side CSS/rendering bug. No DB state is needed.
# The repro lives entirely in a question authored in the live-mounted exampleCourse:
#   exampleCourse/questions/element/issue4371LabelSpace/
# with math labels carrying a trailing space ("$L$ is ") on pl-string-input and
# pl-symbolic-input. PL auto-syncs exampleCourse on boot, so the question is
# available at the instructor question preview; the scenario renders it and
# measures the pixel gap eaten by Bootstrap's flex `.input-group-text`.

echo "setup: done (no DB seeding required — client-side render bug)"
