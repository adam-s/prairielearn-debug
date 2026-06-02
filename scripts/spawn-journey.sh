#!/usr/bin/env bash
#
# spawn-journey.sh — create a debugging journey from a GitHub issue or PR.
#
# Creates: journeys/<id>/ (journey.json, reproduction.md, setup.sh, scenario.ts)
#          and a git worktree of PrairieLearn on the issue/PR branch, isolated
#          under /tmp so the harness repo and PL main checkout stay clean.
#
# Usage:
#   ./scripts/spawn-journey.sh --issue 12345
#   ./scripts/spawn-journey.sh --pr 67890
#   ./scripts/spawn-journey.sh --issue 12345 --branch some-branch
#
set -euo pipefail

HARNESS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PL_MAIN="${PL_MAIN:-/Users/adamsohn/Projects/Temp/PrairieLearn}"
WORKTREE_ROOT="/tmp/prairielearn-debug-worktrees"

ISSUE_ID="" PR_ID="" BRANCH=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --issue) ISSUE_ID="$2"; shift 2 ;;
    --pr) PR_ID="$2"; shift 2 ;;
    --branch) BRANCH="$2"; shift 2 ;;
    *) echo "unknown option: $1" >&2; exit 1 ;;
  esac
done

[[ -n "$ISSUE_ID" || -n "$PR_ID" ]] || { echo "usage: $0 --issue <N> | --pr <N>" >&2; exit 1; }
[[ -d "$PL_MAIN/.git" ]] || { echo "error: PL main checkout not found at $PL_MAIN (set PL_MAIN)" >&2; exit 1; }

if [[ -n "$ISSUE_ID" ]]; then
  JOURNEY_ID="issue-$ISSUE_ID"; KIND="issue"; NUMBER="$ISSUE_ID"
else
  JOURNEY_ID="pr-$PR_ID"; KIND="pr"; NUMBER="$PR_ID"
fi
JOURNEY_DIR="$HARNESS_DIR/journeys/$JOURNEY_ID"
WORKTREE_PATH="$WORKTREE_ROOT/$JOURNEY_ID/prairielearn"

echo "=== Spawning $JOURNEY_ID ==="
mkdir -p "$JOURNEY_DIR"

# --- 1. GitHub metadata ----------------------------------------------------
echo "Fetching GitHub metadata..."
if [[ "$KIND" == "issue" ]]; then
  meta="$(gh issue view "$ISSUE_ID" --repo PrairieLearn/PrairieLearn --json title,body,url,state)"
  TITLE="$(jq -r '.title' <<<"$meta")"
  BODY="$(jq -r '.body' <<<"$meta")"
  URL="$(jq -r '.url' <<<"$meta")"
  BRANCH="${BRANCH:-issue-$ISSUE_ID}"   # issues have no branch; create a fresh one off main
  BASE_REF="$(git -C "$PL_MAIN" symbolic-ref --short HEAD 2>/dev/null || echo master)"
else
  meta="$(gh pr view "$PR_ID" --repo PrairieLearn/PrairieLearn --json title,body,url,headRefName,headRepositoryOwner)"
  TITLE="$(jq -r '.title' <<<"$meta")"
  BODY="$(jq -r '.body' <<<"$meta")"
  URL="$(jq -r '.url' <<<"$meta")"
  BRANCH="${BRANCH:-$(jq -r '.headRefName' <<<"$meta")}"
  BASE_REF=""
fi
echo "  title : $TITLE"
echo "  branch: $BRANCH"

# --- 2. journey.json -------------------------------------------------------
cat > "$JOURNEY_DIR/journey.json" <<EOF
{
  "id": "$JOURNEY_ID",
  "kind": "$KIND",
  "number": "$NUMBER",
  "title": $(jq -Rs . <<<"$TITLE"),
  "branch": "$BRANCH",
  "url": "$URL",
  "worktree": "$WORKTREE_PATH",
  "artifacts": "/tmp/prairielearn-debug/$JOURNEY_ID",
  "created_at": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "status": "gathering"
}
EOF

# --- 3. reproduction.md, setup.sh, scenario.ts (from templates) -----------
TEMPLATES="$HARNESS_DIR/templates"
{
  echo "# $JOURNEY_ID: $TITLE"
  echo ""
  echo "Source: $URL"
  echo ""
  echo "## Problem"
  echo "_(1–2 sentences — what's broken)_"
  echo ""
  echo "## Reproduce"
  echo "1. …"
  echo ""
  echo "## Expected vs Actual"
  echo "- Expected: …"
  echo "- Actual: …"
  echo ""
  echo "## Root-cause hypothesis"
  echo "_(frontend / API / SQL / TS⇄Python boundary / race / migration)_"
  echo "Ring-0 suspect file(s) for trace injection: …"
  echo ""
  echo "## Issue body"
  echo '```'
  echo "$BODY"
  echo '```'
} > "$JOURNEY_DIR/reproduction.md"

cp "$TEMPLATES/setup.sh" "$JOURNEY_DIR/setup.sh" 2>/dev/null || cat > "$JOURNEY_DIR/setup.sh" <<'EOF'
#!/usr/bin/env bash
# Seed the issue state. Runs inside the app container before the scenario.
set -euo pipefail
echo "setup: loading test data…"
# psql -h postgres -U postgres -d postgres <<'SQL'
# SQL
echo "setup: done"
EOF
chmod +x "$JOURNEY_DIR/setup.sh"

cp "$TEMPLATES/scenario.ts" "$JOURNEY_DIR/scenario.ts" 2>/dev/null || cat > "$JOURNEY_DIR/scenario.ts" <<'EOF'
import { test, expect } from '@playwright/test';
// Helpers: @pldebug/dev-tools/journey (setPersona, gotoRendered, shot)
test('reproduce', async ({ page }) => {
  await page.goto('http://localhost:3001/pl');
  // TODO navigate to the affected page, trigger the bug, screenshot, assert
});
EOF

# --- 4. git worktree off the PL main repo ---------------------------------
echo "Creating worktree at $WORKTREE_PATH ..."
mkdir -p "$WORKTREE_ROOT/$JOURNEY_ID"
if [[ ! -d "$WORKTREE_PATH/.git" && ! -f "$WORKTREE_PATH/.git" ]]; then
  if [[ "$KIND" == "pr" ]]; then
    # Fetch the PR head into a local branch, then add a worktree on it.
    git -C "$PL_MAIN" fetch origin "pull/$PR_ID/head:$BRANCH" 2>/dev/null \
      || git -C "$PL_MAIN" fetch origin "$BRANCH:$BRANCH" 2>/dev/null || true
    git -C "$PL_MAIN" worktree add "$WORKTREE_PATH" "$BRANCH"
  else
    # New branch off the current main HEAD for issue work.
    git -C "$PL_MAIN" worktree add -b "$BRANCH" "$WORKTREE_PATH" "$BASE_REF"
  fi
else
  echo "  worktree already exists, reusing"
fi

cat <<EOF

✓ Journey ready: $JOURNEY_DIR
  worktree : $WORKTREE_PATH
  artifacts: /tmp/prairielearn-debug/$JOURNEY_ID

Next:
  1. Fill in reproduction.md (note the ring-0 suspect file)
  2. Edit setup.sh + scenario.ts
  3. (optional) ./scripts/inject-trace.sh --worktree "$WORKTREE_PATH"   # spine
  4. ./scripts/run-journey.sh --issue $NUMBER
EOF
