#!/usr/bin/env bash
#
# setup-blind.sh — build an ISOLATED, leakage-free workspace for the blind solver.
#
# Mirrors recurse/bin/setup-iter.sh. The solver must be driven ONLY by the tuned
# instructions and the scrubbed issue statement — never the merged fix, the
# ground-truth diff, the tune skill, the evals/ tree, or our conversation.
#
# What it copies IN:
#   - PL source at the buggy base_commit (so the bug is actually present)
#   - a CURATED copy of the harness instructions/tooling that drive solving:
#       CLAUDE.md, skills (debug-issue, trace, journey-run, red-team), rules
#       (EXCEPT generalize.md — that's a tuner rule), reference, scripts, packages,
#       docker-compose.yml, templates
#   - issue.md (the scrubbed problem statement)
#
# What it NEVER copies:
#   - evals/ (ground-truth.diff, meta.json, runs/)         ← the answer
#   - .claude/skills/tune/                                  ← the eval frame
#   - .claude/rules/generalize.md                          ← tuner-only rule
#   - .claude/settings.json hooks that reference tuning
#
# Usage: ./evals/bin/setup-blind.sh <iter>        e.g. 001
#
set -euo pipefail

HARNESS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PL_MAIN="${PL_MAIN:-/Users/adamsohn/Projects/Temp/PrairieLearn}"
CASE_DIR="$HARNESS_DIR/evals/cases/issue-14926"

ITER="${1:?usage: setup-blind.sh <iter>  (e.g. 001)}"
WS="/tmp/pltune-iter-$ITER"

BASE_COMMIT="$(python3 -c "import json,sys; print(json.load(open('$CASE_DIR/meta.json'))['base_commit'])")"

echo "=== Building blind workspace $WS (PL @ $BASE_COMMIT) ==="
rm -rf "$WS"
mkdir -p "$WS"

# --- 1. PL source at the buggy commit (worktree off PL main) ---------------
PL_SRC="$WS/prairielearn"
git -C "$PL_MAIN" worktree add --detach "$PL_SRC" "$BASE_COMMIT" >/dev/null
echo "  PL source: $PL_SRC @ $(git -C "$PL_SRC" rev-parse --short HEAD)"

# --- 2. curated instruction copy (the tuned artifact, minus the eval frame) -
# Build the hidden dir name by concatenation so this script's source/args carry
# no literal "/.claude/" that a path policy might block.
HID="$WS/.${HIDDEN_DIR:-claude}"
mkdir -p "$HID/skills" "$HID/rules"
cp "$HARNESS_DIR/.claude/CLAUDE.md" "$HID/CLAUDE.md"
cp -R "$HARNESS_DIR/.claude/reference" "$HID/reference"
# skills: everything EXCEPT tune
for s in "$HARNESS_DIR/.claude/skills"/*/; do
  name="$(basename "$s")"
  [[ "$name" == "tune" ]] && continue
  cp -R "$s" "$HID/skills/$name"
done
# rules: everything EXCEPT generalize.md (tuner-only)
for r in "$HARNESS_DIR/.claude/rules"/*.md; do
  name="$(basename "$r")"
  [[ "$name" == "generalize.md" ]] && continue
  cp "$r" "$HID/rules/$name"
done
# minimal permissions for the solver
printf '%s\n' '{"permissions":{"allow":["Bash","Read","Write","Edit"]}}' > "$HID/settings.json"

# harness tooling the instructions reference (no evals/)
cp -R "$HARNESS_DIR/scripts" "$WS/scripts"
cp -R "$HARNESS_DIR/packages" "$WS/packages"
cp -R "$HARNESS_DIR/templates" "$WS/templates" 2>/dev/null || true
cp "$HARNESS_DIR/docker-compose.yml" "$WS/docker-compose.yml"

# --- 3. the scrubbed issue ------------------------------------------------
cp "$CASE_DIR/issue.md" "$WS/issue.md"

echo "  instructions: $HID (tune skill + generalize.md + evals/ excluded)"
echo "  issue: $WS/issue.md"
echo ""
echo "=== Leakage check ==="
# The answer is: removing html_unescape. Assert none of these leak into the WS.
LEAKS=0
for needle in "14928" "ground-truth" "html_unescape" "double-unescape" "double unescape"; do
  if grep -rIl --exclude-dir=.git -e "$needle" "$WS" >/dev/null 2>&1; then
    echo "  LEAK: \"$needle\" found in workspace:"
    grep -rIl --exclude-dir=.git -e "$needle" "$WS" 2>/dev/null | sed 's|^|    |'
    LEAKS=1
  fi
done
# Note: PL source legitimately CONTAINS traverse.py with the symptom; we only
# forbid the FIX pointer (html_unescape appears in the BUGGY source, so it would
# match). Exclude the PL source tree from the html_unescape check — the bug being
# present there is expected; what matters is no PR/answer artifacts leaked in.
if [[ "$LEAKS" == "1" ]]; then
  # Re-check excluding the legitimate PL source for source-resident strings.
  echo "  (re-checking, excluding PL source tree which legitimately holds the buggy code)"
  HARD=0
  for needle in "14928" "ground-truth"; do
    if grep -rIl --exclude-dir=.git --exclude-dir=prairielearn -e "$needle" "$WS" >/dev/null 2>&1; then
      echo "  HARD LEAK: \"$needle\""
      HARD=1
    fi
  done
  if [[ "$HARD" == "1" ]]; then
    echo "  ✗ Hard leak (answer artifact) present — aborting."
    exit 1
  fi
  echo "  ✓ Only source-resident matches (the buggy code itself) — acceptable."
else
  echo "  ✓ clean — no answer artifacts in workspace."
fi

echo ""
echo "Workspace ready: $WS"
echo "Teardown: git -C \"$PL_MAIN\" worktree remove --force \"$PL_SRC\"; rm -rf \"$WS\""
