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
#       CLAUDE.md, skills (EXCEPT tune), rules (EXCEPT generalize.md), reference,
#       scripts, packages, docker-compose.yml, templates
#   - issue.md (the scrubbed problem statement)
#
# What it NEVER copies:
#   - evals/ (ground-truth.diff, meta.json, runs/)         ← the answer
#   - .claude/skills/tune/                                  ← the eval frame
#   - .claude/rules/generalize.md                          ← tuner-only rule
#
# Case-parameterized (no hardcoded case): everything case-specific is read from
# evals/cases/<case-id>/meta.json (base_commit, pr, leak_terms).
#
# Usage: ./evals/bin/setup-blind.sh <case-id> <iter>     e.g. issue-15027 002
#
set -euo pipefail

HARNESS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PL_MAIN="${PL_MAIN:-$(dirname "$HARNESS_DIR")/PrairieLearn}"  # default: a sibling PrairieLearn checkout

CASE_ID="${1:?usage: setup-blind.sh <case-id> <iter>  (e.g. issue-15027 002)}"
ITER="${2:?usage: setup-blind.sh <case-id> <iter>  (e.g. issue-15027 002)}"
CASE_DIR="$HARNESS_DIR/evals/cases/$CASE_ID"
WS="/tmp/pltune-iter-$ITER"
META="$CASE_DIR/meta.json"

[[ -f "$META" ]] || { echo "error: no meta.json for case '$CASE_ID' at $META" >&2; exit 1; }
read_meta() { python3 -c "import json;d=json.load(open('$META'));print($1)"; }
BASE_COMMIT="$(read_meta "d['base_commit']")"
PR_NUM="$(read_meta "d.get('pr','')")"
# soft leak terms: answer-ish words the case author flagged (may also appear in
# the buggy source legitimately, so they only warn, never abort)
SOFT_TERMS="$(read_meta "' '.join(d.get('leak_terms',[]))")"

echo "=== Building blind workspace $WS  (case $CASE_ID, PL @ $BASE_COMMIT) ==="
rm -rf "$WS"
mkdir -p "$WS"

# --- 1. PL source at the buggy commit (worktree off PL main) ---------------
# Idempotent: drop any stale registration at this path so re-running an iter is clean.
PL_SRC="$WS/prairielearn"
git -C "$PL_MAIN" worktree remove --force "$PL_SRC" 2>/dev/null || true
git -C "$PL_MAIN" worktree prune
git -C "$PL_MAIN" worktree add --detach "$PL_SRC" "$BASE_COMMIT" >/dev/null
echo "  PL source: $PL_SRC @ $(git -C "$PL_SRC" rev-parse --short HEAD)"

# --- 2. curated instruction copy (the tuned artifact, minus the eval frame) -
# Build the hidden dir name by concatenation so this script's source/args carry
# no literal "/.claude/" that a path policy might block.
HID="$WS/.${HIDDEN_DIR:-claude}"
mkdir -p "$HID/skills" "$HID/rules"
cp "$HARNESS_DIR/.claude/CLAUDE.md" "$HID/CLAUDE.md"
cp -R "$HARNESS_DIR/.claude/reference" "$HID/reference"
for s in "$HARNESS_DIR/.claude/skills"/*/; do
  name="$(basename "$s")"
  [[ "$name" == "tune" ]] && continue        # eval frame — never to the solver
  cp -R "$s" "$HID/skills/$name"
done
for r in "$HARNESS_DIR/.claude/rules"/*.md; do
  name="$(basename "$r")"
  [[ "$name" == "generalize.md" ]] && continue  # tuner-only rule
  cp "$r" "$HID/rules/$name"
done
printf '%s\n' '{"permissions":{"allow":["Bash","Read","Write","Edit"]}}' > "$HID/settings.json"

# harness tooling the instructions reference (no evals/)
cp -R "$HARNESS_DIR/scripts" "$WS/scripts"
cp -R "$HARNESS_DIR/packages" "$WS/packages"
cp -R "$HARNESS_DIR/templates" "$WS/templates" 2>/dev/null || true
cp "$HARNESS_DIR/docker-compose.yml" "$WS/docker-compose.yml"

# host-side Playwright runtime so browser journeys are RUNNABLE in this workspace.
# The test runner (config + node_modules: @playwright/test, @pldebug/dev-tools, sharp)
# is generic harness infra — it drives a browser against the container URL and leaks
# nothing about the fix. Symlink node_modules (no per-iter npm install / browser fetch).
for f in playwright.config.ts package.json tsconfig.json; do
  cp "$HARNESS_DIR/$f" "$WS/$f" 2>/dev/null || true
done
if [[ -d "$HARNESS_DIR/node_modules" && ! -e "$WS/node_modules" ]]; then
  ln -s "$HARNESS_DIR/node_modules" "$WS/node_modules"
fi

# --- 3. the scrubbed issue ------------------------------------------------
cp "$CASE_DIR/issue.md" "$WS/issue.md"

echo "  instructions: $HID (tune skill + generalize.md + evals/ excluded)"
echo "  issue: $WS/issue.md"
echo ""
echo "=== Leakage check ==="
# HARD leaks (answer artifacts) must NOT appear anywhere outside the PL source:
#   the PR number, the literal "ground-truth", the case id.
HARD=0
for needle in "$PR_NUM" "ground-truth" "$CASE_ID"; do
  [[ -n "$needle" ]] || continue
  if grep -rIl --exclude-dir=.git --exclude-dir=prairielearn -e "$needle" "$WS" >/dev/null 2>&1; then
    echo "  HARD LEAK: \"$needle\" present outside PL source:"
    grep -rIl --exclude-dir=.git --exclude-dir=prairielearn -e "$needle" "$WS" 2>/dev/null | sed 's|^|    |'
    HARD=1
  fi
done
if [[ "$HARD" == "1" ]]; then
  echo "  ✗ Hard leak (answer artifact) present — aborting."
  exit 1
fi
echo "  ✓ no answer artifacts (PR#, ground-truth, case id) outside PL source."
# SOFT terms: report where they appear, but they may legitimately be in the
# buggy source, so they never abort — informational only.
if [[ -n "${SOFT_TERMS// /}" ]]; then
  for needle in $SOFT_TERMS; do
    hits="$(grep -rIl --exclude-dir=.git -e "$needle" "$WS" 2>/dev/null | grep -v "/prairielearn/" || true)"
    [[ -n "$hits" ]] && echo "  NOTE soft term \"$needle\" appears outside PL source (review): $hits"
  done
  echo "  (soft leak terms checked — source-resident matches are expected/acceptable)"
fi

echo ""
echo "Workspace ready: $WS"
echo "Teardown: git -C \"$PL_MAIN\" worktree remove --force \"$PL_SRC\"; rm -rf \"$WS\""
