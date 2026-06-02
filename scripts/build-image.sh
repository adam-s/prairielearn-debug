#!/usr/bin/env bash
#
# build-image.sh — build the PL image OUR way, overriding the Dockerfile in our
# own space (PL main stays pristine — we don't ask it to change, we build it our way).
#
# Why the override: PL's Dockerfile uses `COPY --parents` (the dockerfile `1-labs`
# frontend) but ships no `# syntax=` directive, so a plain `docker build` fails with
# "unknown flag: --parents". We prepend the labs syntax directive to a throwaway copy
# and build that with buildx. Nothing is written into the PL checkout.
#
# This is the pattern for the whole harness: to get something running, write a script
# that overrides the offending code/values just-in-time, never mutating the source.
#
# Usage:
#   ./scripts/build-image.sh                       # tag pl-debug:base from $PL_MAIN
#   ./scripts/build-image.sh pl-debug:issue-N <worktree>   # build from a worktree
#
set -euo pipefail

PL_MAIN="${PL_MAIN:-/Users/adamsohn/Projects/Temp/PrairieLearn}"
TAG="${1:-pl-debug:base}"
CTX="${2:-$PL_MAIN}"

[[ -f "$CTX/Dockerfile" ]] || { echo "error: no Dockerfile in build context $CTX" >&2; exit 1; }

PATCHED="$(mktemp "${TMPDIR:-/tmp}/Dockerfile.pl-debug.XXXXXX")"
trap 'rm -f "$PATCHED"' EXIT
# Prepend the labs frontend directive; keep PL's own parser directives below it.
{ echo '# syntax=docker/dockerfile:1-labs'; cat "$CTX/Dockerfile"; } > "$PATCHED"

echo "Building $TAG from $CTX (patched Dockerfile → labs frontend, buildx)…"
DOCKER_BUILDKIT=1 docker buildx build -f "$PATCHED" -t "$TAG" "$CTX"
echo "✓ built $TAG"
