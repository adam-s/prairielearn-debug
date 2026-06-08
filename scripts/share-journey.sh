#!/usr/bin/env bash
#
# share-journey.sh — publish a VERIFIED fix to the USER'S OWN FORK as an issue + PR.
#
# This is the ONLY sanctioned path from a journey to GitHub, and it targets the
# FORK exclusively — never upstream PrairieLearn/PrairieLearn. The worktree's
# `origin` points at upstream (it is branched from the read-only PL main checkout),
# so this script never pushes to `origin`: it adds a dedicated `fork` remote and
# pushes there, and runs every `gh` call with `-R <fork>`. A PreToolUse hook
# (guard-upstream-push.sh) independently hard-blocks any stray upstream push/PR.
#
# Stages (default `all`, in order):
#   fork   — ensure the fork exists + Issues enabled (forks have Issues OFF by default)
#   remote — add/update a `fork` git remote in the worktree
#   push   — set worktree-local identity, then push the journey branch to the fork
#   issue  — gh issue create -R <fork>  (from --issue-body; captures the number)
#   pr     — gh pr create  -R <fork> --base <fork default branch> --head <branch>
#
# Prerequisites you do BEFORE running this (in the /contribute skill):
#   - the fix + a regression test are COMMITTED on the journey branch
#   - inject-trace.sh --revert has run (no trace lines ride along in the diff)
#   - the commit message ends with a `Co-Authored-By: Claude ...` trailer
#
# Usage:
#   ./scripts/share-journey.sh --issue N \
#       --title "Fix <verb> <effect>" \
#       --issue-body journeys/issue-N/issue-body.md \
#       --pr-body    journeys/issue-N/pr-body.md
#   Flags: --fork <owner/repo> (default <gh-user>/PrairieLearn) · --branch <name>
#          --stage all|fork|remote|push|issue|pr · --draft · --dry-run
#          --name "Author" --email "addr"   (default: your GitHub no-reply identity)
#
set -euo pipefail

HARNESS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PL_UPSTREAM="PrairieLearn/PrairieLearn"

ISSUE_ID="" PR_ID="" LOCAL="" FORK="" BRANCH="" STAGE="all"
ISSUE_BODY="" PR_BODY="" TITLE="" DRAFT="" DRYRUN="" NAME="" EMAIL=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --issue) ISSUE_ID="$2"; shift 2 ;;
    --pr) PR_ID="$2"; shift 2 ;;
    --local) LOCAL=1; shift ;;
    --fork) FORK="$2"; shift 2 ;;
    --branch) BRANCH="$2"; shift 2 ;;
    --stage) STAGE="$2"; shift 2 ;;
    --issue-body) ISSUE_BODY="$2"; shift 2 ;;
    --pr-body) PR_BODY="$2"; shift 2 ;;
    --title) TITLE="$2"; shift 2 ;;
    --draft) DRAFT=1; shift ;;
    --dry-run) DRYRUN=1; shift ;;
    --name) NAME="$2"; shift 2 ;;
    --email) EMAIL="$2"; shift 2 ;;
    *) echo "unknown option: $1" >&2; exit 1 ;;
  esac
done

# --- resolve journey + worktree + branch ----------------------------------
if [[ -n "$LOCAL" ]]; then JOURNEY_ID="local"
elif [[ -n "$ISSUE_ID" ]]; then JOURNEY_ID="issue-$ISSUE_ID"
elif [[ -n "$PR_ID" ]]; then JOURNEY_ID="pr-$PR_ID"
elif [[ -f "$(pwd)/journey.json" ]]; then JOURNEY_ID="$(jq -r .id "$(pwd)/journey.json")"
else echo "usage: $0 --issue N | --pr N | --local  ..." >&2; exit 1
fi
JOURNEY_DIR="$HARNESS_DIR/journeys/$JOURNEY_ID"
if [[ -e "$HARNESS_DIR/prairielearn/.git" ]]; then WT="$HARNESS_DIR/prairielearn"
else WT="/tmp/prairielearn-debug-worktrees/$JOURNEY_ID/prairielearn"; fi
[[ -d "$WT" ]] || { echo "error: worktree missing at $WT (spawn the journey first)" >&2; exit 1; }

if [[ -z "$BRANCH" && -f "$JOURNEY_DIR/journey.json" ]]; then
  BRANCH="$(jq -r '.branch // empty' "$JOURNEY_DIR/journey.json")"
fi
BRANCH="${BRANCH:-$(git -C "$WT" symbolic-ref --short HEAD 2>/dev/null || echo HEAD)}"

# --- identity + fork (derived from the authenticated gh user; generalizes) -
GH_LOGIN="$(gh api user --jq .login)"
GH_ID="$(gh api user --jq .id)"
GH_NAME="$(gh api user --jq '.name // .login')"
FORK="${FORK:-$GH_LOGIN/PrairieLearn}"
NAME="${NAME:-$GH_NAME}"
EMAIL="${EMAIL:-${GH_ID}+${GH_LOGIN}@users.noreply.github.com}"   # GitHub no-reply: keeps personal email private

[[ "$FORK" != "$PL_UPSTREAM" ]] || {
  echo "REFUSING: --fork is upstream ($PL_UPSTREAM). This script is fork-only." >&2; exit 1; }

echo "share-journey: journey=$JOURNEY_ID  fork=$FORK  branch=$BRANCH  stage=$STAGE${DRYRUN:+  (DRY-RUN)}"
ISSUE_NUM=""

ensure_fork() {
  echo "== fork: ensure $FORK exists + Issues enabled =="
  if gh repo view "$FORK" >/dev/null 2>&1; then
    echo "   exists: $FORK"
  else
    echo "   creating fork of $PL_UPSTREAM -> $FORK"
    [[ -n "$DRYRUN" ]] || gh repo fork "$PL_UPSTREAM" --clone=false --remote=false
  fi
  echo "   enabling Issues on $FORK (forks default to OFF)"
  [[ -n "$DRYRUN" ]] || gh repo edit "$FORK" --enable-issues >/dev/null
  echo "   syncing $FORK default branch from upstream (keeps the PR base current)"
  [[ -n "$DRYRUN" ]] || gh repo sync "$FORK" 2>/dev/null || echo "   (sync skipped/failed — non-fatal)"
}

ensure_remote() {
  echo "== remote: 'fork' -> $FORK (worktree) =="
  local url="https://github.com/$FORK.git"
  if git -C "$WT" remote get-url fork >/dev/null 2>&1; then
    [[ -n "$DRYRUN" ]] || git -C "$WT" remote set-url fork "$url"
  else
    [[ -n "$DRYRUN" ]] || git -C "$WT" remote add fork "$url"
  fi
  echo "   fork -> $url"
}

push_branch() {
  echo "== push: $BRANCH -> fork =="
  echo "   identity (worktree-local only): $NAME <$EMAIL>"
  [[ -n "$DRYRUN" ]] || { git -C "$WT" config user.name "$NAME"; git -C "$WT" config user.email "$EMAIL"; }
  if [[ -n "$(git -C "$WT" status --porcelain)" ]]; then
    echo "   WARNING: worktree has uncommitted changes — commit the fix (+ regression test) first." >&2
    echo "            Run ./scripts/inject-trace.sh --worktree \"$WT\" --revert before committing." >&2
  fi
  if ! git -C "$WT" remote get-url fork >/dev/null 2>&1; then
    if [[ -n "$DRYRUN" ]]; then
      echo "   (dry-run: the 'fork' remote would be added by the remote stage)"
    else
      echo "   error: no 'fork' remote — run stage 'remote' first." >&2; return 1
    fi
  fi
  [[ -n "$DRYRUN" ]] || git -C "$WT" push -u fork "$BRANCH"
  echo "   pushed $BRANCH -> fork"
}

create_issue() {
  echo "== issue: create on $FORK =="
  [[ -n "$ISSUE_BODY" && -f "$ISSUE_BODY" ]] || { echo "   error: --issue-body <file> required" >&2; return 1; }
  local title="${TITLE:-$(sed -n 's/^#\+[[:space:]]*//p' "$ISSUE_BODY" | head -1)}"
  title="${title:-$JOURNEY_ID}"
  # Derive the fork label from the UPSTREAM issue's type so it mirrors upstream
  # (Task->task, Enhancement->enhancement, anything else / no type -> bug). Read-only
  # upstream API call; the fork is the only write target. Ensure the label exists.
  local label="bug"
  if [[ -n "$ISSUE_ID" ]]; then
    local utype; utype="$(gh api repos/$PL_UPSTREAM/issues/"$ISSUE_ID" --jq '.type.name' 2>/dev/null | awk '{print tolower($0)}')"
    case "$utype" in task) label=task ;; enhancement) label=enhancement ;; *) label=bug ;; esac
  fi
  [[ -n "$DRYRUN" ]] || gh label create "$label" -R "$FORK" 2>/dev/null || true
  if [[ -n "$DRYRUN" ]]; then echo "   DRY: gh issue create -R $FORK --title \"$title\" --body-file $ISSUE_BODY --label $label"; return 0; fi
  local url; url="$(gh issue create -R "$FORK" --title "$title" --body-file "$ISSUE_BODY" --label "$label")"
  ISSUE_NUM="${url##*/}"
  echo "   created: $url"
}

create_pr() {
  echo "== pr: create on $FORK (fork-internal: branch -> fork default) =="
  [[ -n "$PR_BODY" && -f "$PR_BODY" ]] || { echo "   error: --pr-body <file> required" >&2; return 1; }
  local base; base="$(gh repo view "$FORK" --json defaultBranchRef --jq .defaultBranchRef.name 2>/dev/null || echo master)"
  local title="${TITLE:-$(sed -n 's/^#\+[[:space:]]*//p' "$PR_BODY" | head -1)}"
  title="${title:-$JOURNEY_ID}"
  # if we just created an issue, prepend a same-repo "closes #N" link (fork-internal; no upstream ref)
  local bodyfile="$PR_BODY"
  if [[ -n "$ISSUE_NUM" ]]; then
    bodyfile="$(mktemp)"; { echo "closes #${ISSUE_NUM}"; echo; cat "$PR_BODY"; } > "$bodyfile"
  fi
  if [[ -n "$DRYRUN" ]]; then
    echo "   DRY: gh pr create -R $FORK --base $base --head $BRANCH --title \"$title\" --body-file $bodyfile ${DRAFT:+--draft}"; return 0; fi
  gh pr create -R "$FORK" --base "$base" --head "$BRANCH" --title "$title" --body-file "$bodyfile" ${DRAFT:+--draft}
}

case "$STAGE" in
  all)    ensure_fork; ensure_remote; push_branch; create_issue; create_pr ;;
  fork)   ensure_fork ;;
  remote) ensure_remote ;;
  push)   push_branch ;;
  issue)  create_issue ;;
  pr)     create_pr ;;
  *) echo "unknown stage: $STAGE (all|fork|remote|push|issue|pr)" >&2; exit 1 ;;
esac

echo "✓ share-journey [$STAGE] done — fork-only ($FORK). Upstream untouched."
