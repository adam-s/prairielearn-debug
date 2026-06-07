#!/usr/bin/env bash
#
# setup.sh — seed the issue's broken state. Runs inside the app container
# before the scenario (piped to `bash` via docker exec). Idempotent:
# run-journey.sh starts from a fresh DB (golden template + exampleCourse) every time.
#
# The bug is purely client-side (README hide state not persisted). No DB rows to add.
# We only need questions that HAVE a README so the README card renders. exampleCourse
# is already loaded by run-journey; we resolve the numeric question id for a couple of
# README-bearing qids and write them to the shared artifacts dir so the host-side
# scenario can navigate directly to the preview URLs (the questions list is a hydrated
# table, so direct navigation is far more robust than scraping it).
set -euo pipefail
echo "setup: resolving README question ids…"

# Discover the live PL database (name is prairielearn_<journey-id>; exclude golden/template).
DB=$(psql -U postgres -tAc \
  "select datname from pg_database
    where datname like 'prairielearn\_%'
      and datname not like '%\_golden'
      and datname not like '%template%'
    order by datname limit 1" | tr -d '[:space:]')
echo "setup: using database '${DB}'"

# README-bearing qids in exampleCourse (each ships questions/<qid>/README.md).
PRIMARY_QID="demo/randomPlot"               # also regenerates a new variant on each load
SECOND_QID="template/string-input/random"   # a second, independent question for red-team

write_id () {
  local qid="$1" out="$2" id
  id=$(psql -U postgres -d "$DB" -tAc \
    "select id from questions where qid = '${qid}' and deleted_at is null order by id limit 1" \
    2>/dev/null | tr -d '[:space:]')
  if [[ -z "$id" ]]; then
    echo "setup: WARNING could not resolve qid='${qid}' in '${DB}'" >&2
  else
    echo -n "$id" > "$out"
    echo "setup: ${qid} -> question id ${id}  ($out)"
  fi
}

mkdir -p /workspace/artifacts
write_id "$PRIMARY_QID" /workspace/artifacts/question-id.txt
write_id "$SECOND_QID"  /workspace/artifacts/question-id-2.txt

echo "setup: done"
