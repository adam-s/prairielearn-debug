#!/usr/bin/env bash
#
# setup.sh — seed the issue's broken state. Runs INSIDE the app container before
# the scenario. Idempotent: run-journey.sh starts from a fresh golden DB each run.
#
# #2334: the instructor Access page's legacy access-rules table omits the
# showClosedAssessment / showClosedAssessmentScore columns. exampleCourse already
# ships an assessment that exercises both flags:
#   SectionA / exam / activeAccessRestriction  (rule sets showClosedAssessment:false)
# and exampleCourse is baked into the golden DB, so NO data seeding is needed.
#
# We only resolve that assessment's id and write it to the shared artifacts mount
# (/workspace/artifacts == host $ARTIFACTS_DIR) so the host-side scenario can open
# the exact Access page without scraping the UI.
#
set -uo pipefail
echo "setup: resolving activeAccessRestriction assessment id…"

mkdir -p /workspace/artifacts

# DB name = prairielearn_<workspace-name with non-alnum → underscore> (see pl-entrypoint.sh).
DB="prairielearn_$(printf '%s' "${CONDUCTOR_WORKSPACE_NAME:-debug}" | tr -c '[:alnum:]_' '_')"
echo "setup: querying DB ${DB}"

AID="$(psql -h localhost -U postgres -d "${DB}" -tAc \
  "SELECT a.id
     FROM assessments a
    WHERE a.tid = 'exam/activeAccessRestriction'
    ORDER BY a.id
    LIMIT 1;" 2>/dev/null | tr -d '[:space:]')"

if [[ -z "${AID}" ]]; then
  echo "setup: WARNING — could not find exam/activeAccessRestriction; dumping candidates:"
  psql -h localhost -U postgres -d "${DB}" -tAc \
    "SELECT id, tid FROM assessments WHERE tid LIKE '%activeAccessRestriction%';" 2>/dev/null || true
else
  echo "setup: activeAccessRestriction assessment id = ${AID}"
fi
echo "${AID}" > /workspace/artifacts/assessment_id.txt

echo "setup: done"
