#!/usr/bin/env bash
#
# setup.sh — issue-8836 is a TASK (add Zod validation of the external-grader
# result envelope), not a bug repro. The capability is proven at the slice
# layer with a Vitest unit test against the parser, because a live external
# grader (Docker grading container) is not available in this environment.
#
# No DB seeding is required: the acceptance test exercises the pure parsing
# boundary (`ExternalGradingResultsSchema` / `makeGradingResult`) directly.
# The warm container is still needed so PL's Vitest globalSetup can reach
# Postgres/Redis/S3.
#
set -euo pipefail
echo "setup: issue-8836 is a TASK — no broken state to seed; proof is the parser unit test."
echo "setup: done"
