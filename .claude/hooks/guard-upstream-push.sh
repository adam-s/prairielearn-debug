#!/usr/bin/env bash
#
# PreToolUse(Bash) guard — enforce "never touch upstream PrairieLearn".
#
# A PL journey worktree's `origin` points at the upstream repo (it is branched
# from the read-only PL main checkout). So a stray `git push` or `gh pr/issue
# create` could land on PrairieLearn/PrairieLearn — exactly what must never
# happen. The sanctioned path is scripts/share-journey.sh, which pushes only to a
# `fork` remote and runs gh with `-R <your-fork>`.
#
# This hook hard-denies the dangerous shapes and lets safe pushes through:
#   - any `gh (pr|issue) <write-subcommand>` that names upstream, or that omits an
#     explicit `-R <repo>` (so it would default to the cwd repo = upstream).
#   - any `git push` whose target RESOLVES to PrairieLearn/PrairieLearn (the URL
#     is in the command, or the named remote resolves to the upstream URL).
# It does NOT blanket-block `origin`: pushing this harness repo (origin = your
# own prairielearn-debug) and pushing to a `fork` remote are both allowed.
#
# Mirrors guard-worktree-writes.sh: reads the tool JSON on stdin, emits a
# permission decision JSON on stdout.
set -euo pipefail

UPSTREAM_RE='PrairieLearn/PrairieLearn'
UPSTREAM_URL_RE='github\.com[:/]+PrairieLearn/PrairieLearn(\.git)?/?$'

input="$(cat)"
if command -v jq >/dev/null 2>&1; then
  cmd="$(printf '%s' "$input" | jq -r '.tool_input.command // empty')"
else
  cmd="$(printf '%s' "$input" | sed -n 's/.*"command"[[:space:]]*:[[:space:]]*"\(.*\)".*/\1/p')"
fi
[[ -n "$cmd" ]] || { echo '{}'; exit 0; }

# Command DETECTION runs on a quote-stripped copy so a trigger string that appears
# only inside a quoted argument (e.g. a `grep "gh pr create"` pattern, or an echo)
# does not false-positive as an actual invocation. Upstream-SLUG checks below still
# scan the full command, so a real upstream target is never missed (over-block-safe).
scan="$(printf '%s' "$cmd" | sed -e 's/"[^"]*"//g' -e "s/'[^']*'//g")"

deny() {
  cat <<EOF
{
  "hookSpecificOutput": {
    "hookEventName": "PreToolUse",
    "permissionDecision": "deny",
    "permissionDecisionReason": "BLOCKED (upstream guard): $1 The harness never touches upstream PrairieLearn. Use ./scripts/share-journey.sh (fork-only), push to the 'fork' remote, or pass an explicit '-R <your-fork>'. See .claude/hooks/guard-upstream-push.sh and rules/worktree-boundaries.md."
  }
}
EOF
  exit 0
}

# --- gh issue/pr WRITE subcommands ----------------------------------------
if printf '%s' "$scan" | grep -Eq 'gh[[:space:]]+(pr|issue)[[:space:]]+(create|comment|edit|close|reopen|merge|review|ready|lock|unlock|delete|develop|transfer|pin|unpin)'; then
  if printf '%s' "$cmd" | grep -q "$UPSTREAM_RE"; then
    deny "this gh command targets upstream ($UPSTREAM_RE)."
  fi
  if ! printf '%s' "$scan" | grep -Eq '(-R|--repo)[[:space:]]'; then
    deny "this gh write command has no explicit '-R <repo>', so it defaults to the current repo — which for a PL worktree is upstream."
  fi
fi

# --- git push -------------------------------------------------------------
if printf '%s' "$scan" | grep -Eq '(^|[;&|[:space:]])git([[:space:]]+-[^[:space:]]+|[[:space:]]+-C[[:space:]]+[^[:space:]]+)*[[:space:]]+push([[:space:]]|$)'; then
  # 1. explicit upstream slug/URL anywhere in the command
  if printf '%s' "$cmd" | grep -q "$UPSTREAM_RE"; then
    deny "git push references upstream ($UPSTREAM_RE)."
  fi
  # 2. resolve the repo directory: `git -C <dir>`, else a leading `cd <dir>`, else the hook cwd
  dir="$(printf '%s' "$scan" | awk '{for(i=1;i<=NF;i++) if($i=="-C"){print $(i+1); exit}}')"
  [[ -n "$dir" ]] || dir="$(printf '%s' "$scan" | awk '{if($1=="cd"){print $2; exit}}')"
  [[ -n "$dir" ]] || dir="$PWD"
  # 3. resolve the remote: first non-flag token after `push`; a bare push -> origin
  remote="$(printf '%s' "$scan" | awk '{for(i=1;i<=NF;i++) if($i=="push"){for(j=i+1;j<=NF;j++){if($j ~ /^-/) continue; print $j; exit}}}')"
  remote="${remote:-origin}"
  # 4. deny only when the named remote RESOLVES to the upstream URL
  url="$(git -C "$dir" remote get-url "$remote" 2>/dev/null || true)"
  if printf '%s' "$url" | grep -qiE "$UPSTREAM_URL_RE"; then
    deny "git push to '$remote' resolves to upstream ($url)."
  fi
fi

echo '{}'
