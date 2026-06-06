#!/usr/bin/env bash
#
# spawn-journey.sh — create a debugging journey from a GitHub issue/PR, or from a
# self-contained workspace (local mode).
#
# Two modes:
#   --issue N / --pr N : fetch metadata from GitHub and spawn a PL worktree off PL main.
#   --local            : drive the PL tree already present in this workspace
#                        ($HARNESS_DIR/prairielearn), described by a local issue.md —
#                        NO GitHub, NO PL main. Auto-detected when an in-workspace PL
#                        tree + issue.md exist and no number is given (the eval/clone
#                        case, where the buggy source ships inside the workspace).
#
# Creates: journeys/<id>/ (journey.json, reproduction.md, setup.sh, scenario.ts).
# In GitHub mode it also adds a git worktree of PrairieLearn isolated under /tmp.
#
# Usage:
#   ./scripts/spawn-journey.sh --issue 12345
#   ./scripts/spawn-journey.sh --pr 67890
#   ./scripts/spawn-journey.sh --local            # self-contained workspace
#
set -euo pipefail

HARNESS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PL_MAIN="${PL_MAIN:-$(dirname "$HARNESS_DIR")/PrairieLearn}"  # default: a sibling PrairieLearn checkout
WORKTREE_ROOT="/tmp/prairielearn-debug-worktrees"

ISSUE_ID="" PR_ID="" BRANCH="" LOCAL="" BASE_REF=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --issue) ISSUE_ID="$2"; shift 2 ;;
    --pr) PR_ID="$2"; shift 2 ;;
    --branch) BRANCH="$2"; shift 2 ;;
    --base) BASE_REF="$2"; shift 2 ;;
    --local) LOCAL=1; shift ;;
    *) echo "unknown option: $1" >&2; exit 1 ;;
  esac
done

# Auto-detect self-contained (local) mode: an in-workspace PL tree + issue.md and no
# GitHub number — the source under test already lives beside the harness.
if [[ -z "$ISSUE_ID" && -z "$PR_ID" && -z "$LOCAL" \
      && -e "$HARNESS_DIR/prairielearn/.git" && -f "$HARNESS_DIR/issue.md" ]]; then
  LOCAL=1
fi
[[ -n "$ISSUE_ID" || -n "$PR_ID" || -n "$LOCAL" ]] \
  || { echo "usage: $0 --issue <N> | --pr <N> | --local" >&2; exit 1; }

# --- 1. resolve identity + metadata (mode-specific) -----------------------
if [[ -n "$LOCAL" ]]; then
  JOURNEY_ID="local"; KIND="local"; NUMBER=""
  WORKTREE_PATH="$HARNESS_DIR/prairielearn"
  [[ -e "$WORKTREE_PATH/.git" ]] || { echo "error: --local needs a PL tree at $WORKTREE_PATH" >&2; exit 1; }
  ISSUE_MD="$HARNESS_DIR/issue.md"
  [[ -f "$ISSUE_MD" ]] || { echo "error: --local needs issue.md at $ISSUE_MD" >&2; exit 1; }
  TITLE="$(sed -n 's/^#[[:space:]]*//p' "$ISSUE_MD" | head -1)"; TITLE="${TITLE:-local issue}"
  BODY="$(cat "$ISSUE_MD")"
  URL="(local issue.md)"
  BRANCH="(in-workspace PL tree @ $(git -C "$WORKTREE_PATH" rev-parse --short HEAD 2>/dev/null || echo '?'))"
else
  [[ -d "$PL_MAIN/.git" ]] || { echo "error: PL main checkout not found at $PL_MAIN (set PL_MAIN)" >&2; exit 1; }
  if [[ -n "$ISSUE_ID" ]]; then
    JOURNEY_ID="issue-$ISSUE_ID"; KIND="issue"; NUMBER="$ISSUE_ID"
  else
    JOURNEY_ID="pr-$PR_ID"; KIND="pr"; NUMBER="$PR_ID"
  fi
  WORKTREE_PATH="$WORKTREE_ROOT/$JOURNEY_ID/prairielearn"
  echo "Fetching GitHub metadata..."
  if [[ "$KIND" == "issue" ]]; then
    meta="$(gh issue view "$ISSUE_ID" --repo PrairieLearn/PrairieLearn --json title,body,url,state)"
    TITLE="$(jq -r '.title' <<<"$meta")"; BODY="$(jq -r '.body' <<<"$meta")"; URL="$(jq -r '.url' <<<"$meta")"
    BRANCH="${BRANCH:-issue-$ISSUE_ID}"
    # Base issue branches on CURRENT upstream master (not the possibly-stale local HEAD), so the
    # repro matches what users have and any eventual fork PR is clean. Override with --base <ref>.
    if [[ -z "$BASE_REF" ]]; then
      git -C "$PL_MAIN" fetch --quiet origin 2>/dev/null || echo "  (warning: git fetch origin failed — basing on local refs)" >&2
      if git -C "$PL_MAIN" rev-parse --verify --quiet origin/master >/dev/null; then
        BASE_REF="origin/master"
      else
        BASE_REF="$(git -C "$PL_MAIN" symbolic-ref --short HEAD 2>/dev/null || echo master)"
      fi
    fi
    echo "  base: $BASE_REF ($(git -C "$PL_MAIN" rev-parse --short "$BASE_REF" 2>/dev/null || echo '?'))"
  else
    meta="$(gh pr view "$PR_ID" --repo PrairieLearn/PrairieLearn --json title,body,url,headRefName,headRepositoryOwner)"
    TITLE="$(jq -r '.title' <<<"$meta")"; BODY="$(jq -r '.body' <<<"$meta")"; URL="$(jq -r '.url' <<<"$meta")"
    BRANCH="${BRANCH:-$(jq -r '.headRefName' <<<"$meta")}"; BASE_REF=""
  fi
fi

JOURNEY_DIR="$HARNESS_DIR/journeys/$JOURNEY_ID"
echo "=== Spawning $JOURNEY_ID ==="
echo "  title : $TITLE"
echo "  source: $URL"
mkdir -p "$JOURNEY_DIR"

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
import { test } from '@playwright/test';
// Helpers: @pldebug/dev-tools/journey (setPersona, gotoRendered, shot)
test('reproduce', async ({ page }) => {
  await page.goto('http://127.0.0.1:3010/pl');
  // TODO navigate to the affected page, trigger the bug, screenshot, assert
});
EOF

# --- 4. PL tree: in-workspace (local) or a fresh worktree off PL main -------
if [[ -n "$LOCAL" ]]; then
  echo "Using in-workspace PL tree at $WORKTREE_PATH (no worktree spawned)."
else
  echo "Creating worktree at $WORKTREE_PATH ..."
  mkdir -p "$WORKTREE_ROOT/$JOURNEY_ID"
  if [[ ! -d "$WORKTREE_PATH/.git" && ! -f "$WORKTREE_PATH/.git" ]]; then
    if [[ "$KIND" == "pr" ]]; then
      git -C "$PL_MAIN" fetch origin "pull/$PR_ID/head:$BRANCH" 2>/dev/null \
        || git -C "$PL_MAIN" fetch origin "$BRANCH:$BRANCH" 2>/dev/null || true
      git -C "$PL_MAIN" worktree add "$WORKTREE_PATH" "$BRANCH"
    else
      git -C "$PL_MAIN" worktree add -b "$BRANCH" "$WORKTREE_PATH" "$BASE_REF"
    fi
  else
    echo "  worktree already exists, reusing"
  fi
fi

RUN_ARGS="$([ -n "$LOCAL" ] && echo '--local' || echo "--$KIND $NUMBER")"
cat <<EOF

✓ Journey ready: $JOURNEY_DIR
  worktree : $WORKTREE_PATH
  artifacts: /tmp/prairielearn-debug/$JOURNEY_ID

Next:
  1. Fill in reproduction.md (note the ring-0 suspect file)
  2. Edit setup.sh + scenario.ts
  3. (optional) ./scripts/inject-trace.sh --worktree "$WORKTREE_PATH"   # spine
  4. ./scripts/run-journey.sh $RUN_ARGS
EOF
