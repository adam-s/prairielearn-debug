#!/usr/bin/env bash
#
# cleanup.sh — tear down a journey: stop containers, remove the worktree,
# optionally keep artifacts. The harness repo and PL main stay untouched.
#
# Usage:
#   ./scripts/cleanup.sh --issue 12345
#   ./scripts/cleanup.sh --pr 67890 --keep-artifacts
#
set -euo pipefail

HARNESS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PL_MAIN="${PL_MAIN:-$(dirname "$HARNESS_DIR")/PrairieLearn}"  # default: a sibling PrairieLearn checkout

ISSUE_ID="" PR_ID="" KEEP=false
while [[ $# -gt 0 ]]; do
  case "$1" in
    --issue) ISSUE_ID="$2"; shift 2 ;;
    --pr) PR_ID="$2"; shift 2 ;;
    --keep-artifacts) KEEP=true; shift ;;
    *) echo "unknown option: $1" >&2; exit 1 ;;
  esac
done

if [[ -n "$ISSUE_ID" ]]; then JOURNEY_ID="issue-$ISSUE_ID"
elif [[ -n "$PR_ID" ]]; then JOURNEY_ID="pr-$PR_ID"
else echo "usage: $0 --issue <N> | --pr <N> [--keep-artifacts]" >&2; exit 1
fi

WORKTREE_PATH="/tmp/prairielearn-debug-worktrees/$JOURNEY_ID/prairielearn"
ARTIFACTS_DIR="/tmp/prairielearn-debug/$JOURNEY_ID"

echo "=== Cleaning up $JOURNEY_ID ==="

# 1. stop containers (compose project lives in the harness dir)
( cd "$HARNESS_DIR" && JOURNEY_ID="$JOURNEY_ID" docker compose down -v 2>/dev/null ) || true
echo "  containers stopped"

# 2. remove the git worktree cleanly (so PL's worktree list stays consistent)
if [[ -e "$WORKTREE_PATH" ]]; then
  git -C "$PL_MAIN" worktree remove --force "$WORKTREE_PATH" 2>/dev/null \
    || rm -rf "$WORKTREE_PATH"
  rm -rf "/tmp/prairielearn-debug-worktrees/$JOURNEY_ID"
  git -C "$PL_MAIN" worktree prune 2>/dev/null || true
  echo "  worktree removed"
fi

# 3. artifacts
if [[ "$KEEP" == true ]]; then
  echo "  artifacts kept at $ARTIFACTS_DIR"
else
  rm -rf "$ARTIFACTS_DIR"
  echo "  artifacts removed"
fi

echo "✓ $JOURNEY_ID cleaned. Harness repo and PL main untouched."
