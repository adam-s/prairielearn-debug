#!/usr/bin/env bash
#
# upload-evidence.sh — host PR evidence (screenshots / images) on the fork WITHOUT
# putting them in the PR's code diff.
#
# Why a branch and not a release asset: GitHub serves release-download URLs as
# `application/octet-stream` with `content-disposition: attachment`, so they DOWNLOAD
# instead of rendering inline. raw.githubusercontent.com serves `image/*`, which
# GitHub's Camo proxy renders inline in any issue/PR markdown. So we push images to a
# dedicated `evidence/<id>` branch and print raw URLs. The PR diff is `fix-branch vs
# master`, so this branch never appears in it — the code diff stays clean.
#
# Fork-only by construction (writes go to <gh-user>/PrairieLearn). gh has no command
# for the web drag-drop `user-attachments` uploader (browser/session only); this is
# the automatable equivalent.
#
# Usage:
#   ./scripts/upload-evidence.sh --issue 14680 a.jpg b.jpg ...
#   ./scripts/upload-evidence.sh --pr 14680 a.png ...
#   PL_FORK=adam-s/PrairieLearn ./scripts/upload-evidence.sh --issue N img...
# For each file, prints a ready-to-paste markdown image line referencing its raw URL.
#
set -euo pipefail

ISSUE_ID="" PR_ID="" FILES=()
while [[ $# -gt 0 ]]; do
  case "$1" in
    --issue) ISSUE_ID="$2"; shift 2 ;;
    --pr) PR_ID="$2"; shift 2 ;;
    -*) echo "unknown option: $1" >&2; exit 1 ;;
    *) FILES+=("$1"); shift ;;
  esac
done

if [[ -n "$ISSUE_ID" ]]; then JOURNEY_ID="issue-$ISSUE_ID"
elif [[ -n "$PR_ID" ]]; then JOURNEY_ID="pr-$PR_ID"
else echo "usage: $0 --issue <N> | --pr <N> <image>..." >&2; exit 1; fi
[[ ${#FILES[@]} -gt 0 ]] || { echo "no image files given" >&2; exit 1; }

FORK="${PL_FORK:-$(gh api user --jq .login)/PrairieLearn}"
BRANCH="evidence/${JOURNEY_ID}"
DEST_DIR="evidence-assets" # the branch already namespaces by journey; keep the path flat

echo "evidence → ${FORK} branch ${BRANCH}" >&2

# create the evidence branch at master HEAD if it doesn't exist yet
SHA="$(gh api "repos/${FORK}/git/ref/heads/master" --jq .object.sha)"
if ! gh api "repos/${FORK}/git/ref/heads/${BRANCH}" >/dev/null 2>&1; then
  gh api -X POST "repos/${FORK}/git/refs" -f ref="refs/heads/${BRANCH}" -f sha="${SHA}" >/dev/null
  echo "  created branch ${BRANCH}" >&2
fi

echo "" # blank line, then the paste-ready markdown follows on stdout
for f in "${FILES[@]}"; do
  [[ -f "$f" ]] || { echo "  skip (not a file): $f" >&2; continue; }
  name="$(basename "$f")"
  path="${DEST_DIR}/${name}"
  b64="$(base64 < "$f" | tr -d '\n')"
  # upsert: pass the existing blob sha when the file already exists on the branch
  existing="$(gh api "repos/${FORK}/contents/${path}?ref=${BRANCH}" --jq .sha 2>/dev/null || true)"
  tmp="$(mktemp)"
  if [[ -n "$existing" ]]; then
    jq -n --arg m "evidence: ${name}" --arg b "${BRANCH}" --arg c "${b64}" --arg s "${existing}" \
      '{message:$m,branch:$b,content:$c,sha:$s}' > "$tmp"
  else
    jq -n --arg m "evidence: ${name}" --arg b "${BRANCH}" --arg c "${b64}" \
      '{message:$m,branch:$b,content:$c}' > "$tmp"
  fi
  gh api -X PUT "repos/${FORK}/contents/${path}" --input "$tmp" --jq '.content.path' >/dev/null
  rm -f "$tmp"
  echo "![${name}](https://raw.githubusercontent.com/${FORK}/${BRANCH}/${path})"
done
