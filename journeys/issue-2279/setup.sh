#!/usr/bin/env bash
#
# setup.sh — issue-2279 reproduction state.
#
# The repro requires ONE thing: a question whose question.html uses an
# unrecognized pl-* element. That question lives in the live-mounted worktree
# course at:
#   testCourse/questions/unrecognizedPlElement/{info.json,question.html}
#       question.html: <pl-nonexistent-element answers-name="x"></pl-nonexistent-element>
#
# Because testCourse is live-mounted from the worktree and synced on boot, no
# DB seeding is needed here. This script is intentionally a no-op beyond a sanity
# echo; the broken state is the question file itself.
#
set -euo pipefail
echo "setup: issue-2279 — repro question 'unrecognizedPlElement' is provided by the live-mounted testCourse."
echo "setup: done"
