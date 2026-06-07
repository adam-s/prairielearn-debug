#!/usr/bin/env bash
#
# setup.sh — runs inside the app container before the scenario (piped to `bash`).
#
# This bug is pure CSS layout of the markup emitted by the pl-external-grader-results
# template. The external grader cannot run here (no grader-host/DIND) and only produces a
# results JSON with a long test name. So we render the REAL served template (the same chevron
# call the element's render() uses) with a crafted tests array into the artifacts dir; the
# scenario injects that genuine markup onto a live PL page and screenshots it.
#
# elements/ is live-mounted from the worktree, so this renders whatever template is on disk —
# the unfixed template before the fix, the fixed template after. Idempotent: re-renders each run.
set -euo pipefail
echo "setup: rendering real pl-external-grader-results fragment from the live template…"

ELEM_DIR=/PrairieLearn/apps/prairielearn/elements/pl-external-grader-results
OUT=/workspace/artifacts/fragment.html

cd "$ELEM_DIR"
python3 /workspace/artifacts/render-fragment.py "$OUT"

echo "setup: done (wrote $OUT)"
