#!/usr/bin/env bash
#
# setup.sh — seed the issue's broken state. Runs inside the app container before
# the scenario. Idempotent: run-journey.sh starts from a fresh golden DB each run.
#
# #15050 is a pure client-side (Tanstack table) rendering issue on the instructor
# Questions table. exampleCourse (course id 1, ~210 questions across many topics)
# is already baked into the golden DB, which is all the data the repro needs —
# we just apply a column filter from the browser. No extra seeding required.
#
set -euo pipefail
echo "setup: nothing to seed — exampleCourse Questions table suffices for #15050"
echo "setup: done"
