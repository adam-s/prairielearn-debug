#!/usr/bin/env bash
# Orchestrate a real grading-job-page screenshot for issue-10447.
#
# The grading-job route only serves External jobs (needs a grader host we lack),
# so we: golden-reset, grade an internal question via Playwright (creates job id 1),
# flip that job to External + give it S3 keys (open the gated path), then screenshot
# the rendered page. SHOT_NAME controls the output filename; run once before the fix
# and once after.
#
# Usage: SHOT_NAME=before-grading-job ./run-grading-job-shot.sh
set -euo pipefail

HARNESS_DIR=/tmp/pld-A
JOURNEY_ID=issue-10447
CONTAINER=pl-$JOURNEY_ID
DB=prairielearn_issue_10447
BASE_URL="http://127.0.0.1:${PL_HOST_PORT:-3011}"
JOURNEY_DIR="$HARNESS_DIR/journeys/$JOURNEY_ID"
ARTIFACTS="/tmp/prairielearn-debug/$JOURNEY_ID"
SHOT_NAME="${SHOT_NAME:-grading-job-page}"

cd "$HARNESS_DIR"

echo "== 1. golden reset =="
"$HARNESS_DIR/scripts/db-reset.sh" "$JOURNEY_ID" >/dev/null

run_pw() {
  PL_BASE_URL="$BASE_URL" \
  PL_ARTIFACTS_DIR="$ARTIFACTS/screenshots" \
  PL_JOURNEY_DIR="$JOURNEY_DIR" \
  PL_TEST_RESULT="$ARTIFACTS/test-result-shot.json" \
  MODE="$1" SHOT_NAME="$SHOT_NAME" \
    npx playwright test "$JOURNEY_DIR/scenario.ts" --config "$HARNESS_DIR/playwright.config.ts"
}

echo "== 2. grade demo/calculation as instructor (creates internal grading job) =="
run_pw grade

echo "== 3. flip job 1 -> External + S3 keys (open the gated route) =="
docker exec -i "$CONTAINER" psql -U postgres -d "$DB" >/dev/null <<'SQL'
UPDATE grading_jobs
SET grading_method = 'External',
    s3_bucket = 'fake-grader-bucket',
    s3_root_key = 'job_1',
    output = 'container> running tests...\ncontainer> all tests passed\n'
WHERE id = (SELECT max(id) FROM grading_jobs);
SQL

echo "== 4. screenshot the grading-job page (SHOT_NAME=$SHOT_NAME) =="
run_pw shoot

echo "== done; artifacts in $ARTIFACTS/screenshots =="
ls -1 "$ARTIFACTS/screenshots" | sed 's/^/  /'
