#!/usr/bin/env bash
#
# setup.sh — issue-8859 repro state. Runs INSIDE the app container before the
# scenario, after the golden-template reset.
#
# The repro question lives in the container's baked exampleCourse at
#   /PrairieLearn/exampleCourse/questions/issue8859_mustacheMissingVar/
# (question.html interpolates {{params.country}} / {{params.population}} which
# server.py never sets — mustache silently renders them as empty strings, issue
# 8859). Because it's baked into exampleCourse BEFORE the first golden snapshot,
# load-course syncs it once and every fast golden reset keeps it — so there is
# nothing to seed here.
#
set -euo pipefail
QDIR=/PrairieLearn/exampleCourse/questions/issue8859_mustacheMissingVar
if [[ -d "$QDIR" ]]; then
  echo "setup: repro question present at $QDIR"
else
  echo "setup: WARNING repro question dir missing ($QDIR)"
fi
echo "setup: done"
