#!/usr/bin/env bash
#
# setup.sh — issue-2364 (Don't use 1-hour idle timeout when computing duration
# of timed exams).
#
# No special DB seeding is required for this journey:
#   * The reproduction is server-side SQL/logic (no rendered surface, no fixture).
#   * The regression test (apps/prairielearn/src/tests/examDurationIdleTimeout.test.ts)
#     calls helperServer.before(), which syncs the bundled testCourse and seeds the
#     dev user in-process, then builds an Exam / Homework assessment instance with a
#     single >1h gap and closes it to compute the duration.
#   * The direct duration-logic slice runs against the warm Postgres with crafted
#     VALUES rows (no persisted state needed).
#
set -euo pipefail
echo "setup: no seeding needed for issue-2364 (logic/SQL bug; test self-seeds via helperServer)."
echo "setup: done"
