#!/usr/bin/env bash
#
# PreToolUse(Write|Edit) guard — enforce worktree boundaries.
#
# Three spaces (see rules/worktree-boundaries.md):
#   - Harness repo  : this repo. Editable ONLY when working on the harness itself.
#   - PL main       : $PL_MAIN (default: a sibling PrairieLearn/ checkout) — NEVER edited.
#   - Worktree      : /tmp/prairielearn-debug-worktrees/issue-N/... — all issue edits.
#
# This hook hard-denies the one mistake that corrupts the model: editing the
# main PrairieLearn checkout. That checkout is read-only; all PL edits belong in
# the worktree. Writes to the harness repo and to worktrees are allowed.
#
# Reads the tool-call JSON on stdin; emits a permission decision JSON on stdout.
set -euo pipefail

# A cloner sets PL_MAIN to their PrairieLearn checkout; default is a sibling PrairieLearn dir.
PL_MAIN="${PL_MAIN:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)/PrairieLearn}"

input="$(cat)"
# Extract the target path without requiring jq (fall back to grep/sed).
if command -v jq >/dev/null 2>&1; then
  fpath="$(printf '%s' "$input" | jq -r '.tool_input.file_path // empty')"
else
  fpath="$(printf '%s' "$input" | sed -n 's/.*"file_path"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p')"
fi

# No path → let it through (nothing to guard).
[[ -n "$fpath" ]] || { echo '{}'; exit 0; }

# Deny writes anywhere under the pristine PL main checkout.
case "$fpath" in
  "$PL_MAIN"/*)
    cat <<EOF
{
  "hookSpecificOutput": {
    "hookEventName": "PreToolUse",
    "permissionDecision": "deny",
    "permissionDecisionReason": "BLOCKED: $fpath is inside the pristine PrairieLearn main checkout, which is read-only. All PL edits must go in the issue worktree: /tmp/prairielearn-debug-worktrees/issue-N/prairielearn/. See rules/worktree-boundaries.md."
  }
}
EOF
    exit 0
    ;;
esac

# Otherwise allow.
echo '{}'
