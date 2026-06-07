#!/usr/bin/env bash
#
# setup.sh — seed the issue's broken state. Runs inside the app container
# before the scenario (mounted at /workspace/journey/setup.sh). Idempotent:
# run-journey.sh starts from a fresh DB every time.
#
set -euo pipefail
echo "setup: seeding state for #6153 (large infoAssessment.json)…"

# --- 1. Generate a genuinely large infoAssessment.json (~1000 questions, ~5000 lines)
#        in testCourse. We use testCourse, NOT exampleCourse, because file editing is
#        blocked for example courses (course.example_course → 403). The editor's GET
#        handler reads this file from disk, so size alone drives the repro.
COURSE=/PrairieLearn/testCourse
DIR="$COURSE/courseInstances/Sp15/assessments/bigJsonEditor"
mkdir -p "$DIR"
OUT="$DIR/infoAssessment.json"

NQ=1000

# A few real testCourse QIDs that exist on disk. We reference them repeatedly so the
# file is genuinely large (~1000 question entries, ~5000 lines, ~110 KB — matching the
# issue's 3300-line report) WITHOUT generating thousands of files (which storms the
# dev file-watcher and crash-loops the app). The repeated QIDs produce only a benign
# "questions used more than once" sync warning; the editor reads the file from disk and
# the save writes it to disk regardless, so this exercises the exact load+save path.
QIDS=(addNumbers addVectors partialCredit1 partialCredit2 partialCredit3 \
      fossilFuelsRadio orderBlocks downloadFile customElement blankAnswers)

{
  echo '{'
  echo '  "uuid": "a1b2c3d4-0000-4000-8000-000000006153",'
  echo '  "type": "Exam",'
  echo '  "title": "Big JSON editor repro (#6153)",'
  echo '  "set": "Exam",'
  echo '  "number": "6153",'
  echo '  "allowAccess": [{ "credit": 100 }],'
  echo '  "zones": ['
  echo '    {'
  echo '      "title": "All questions",'
  echo '      "questions": ['
  for ((i=0; i<NQ; i++)); do
    qid="${QIDS[$((i % ${#QIDS[@]}))]}"
    sep=","; [[ $i -eq $((NQ-1)) ]] && sep=""
    printf '        {\n'
    printf '          "id": "%s",\n' "$qid"
    printf '          "autoPoints": %d,\n' $(( (i % 10) + 1 ))
    printf '          "triesPerVariant": 3\n'
    printf '        }%s\n' "$sep"
  done
  echo '      ]'
  echo '    }'
  echo '  ]'
  echo '}'
} > "$OUT"
echo "setup: wrote $OUT — $(wc -l < "$OUT") lines, $(wc -c < "$OUT") bytes"

# --- 1b. The save path always records the course's git HEAD
#         (getOrUpdateCourseCommitHash → `git rev-parse HEAD`), even when
#         fileEditorUseGit is false. testCourse isn't a repo in the container, so
#         initialize one (gated-path opening) so the real write+sync save runs.
if [[ ! -d "$COURSE/.git" ]]; then
  git -C "$COURSE" init -q
  git -C "$COURSE" config user.email "dev@example.com"
  git -C "$COURSE" config user.name "Dev"
  git -C "$COURSE" config commit.gpgsign false
fi
git -C "$COURSE" add -A
git -C "$COURSE" commit -q -m "seed big6153 assessment" || true

# --- 2. Sync testCourse into this journey's DB so the file editor has a course URL.
DB="prairielearn_issue_6153"
cat > /PrairieLearn/apps/prairielearn/.pl-setup-6153.ts <<'TS'
import { loadConfig, config } from "./src/lib/config.js";
import * as sqldb from "@prairielearn/postgres";
import * as namedLocks from "@prairielearn/named-locks";
import * as sprocs from "./src/sprocs/index.js";
import * as syncFromDisk from "./src/sync/syncFromDisk.js";
const logger:any = { info:(...a:any[])=>console.error("[i]",...a), error:(...a:any[])=>console.error("[e]",...a), warn:()=>{}, verbose:()=>{}, debug:()=>{} };
const idle = (e:any)=>console.error("idle",e);
const coursePath = "/PrairieLearn/testCourse";
const db = process.env.PL_LOAD_DB || "prairielearn_issue_6153";
try {
  try { await loadConfig([]); } catch(e){ console.error("loadConfig:", (e as any)?.message); }
  (config as any).devMode = true;
  const pg:any = { user:"postgres", database: db, host:"localhost", port:5432, max:5 };
  await sqldb.initAsync(pg, idle);
  await namedLocks.init(pg, idle, { renewIntervalMs: 60000 });
  try { await sqldb.clearSchemasStartingWith("plload"); } catch {}
  await sqldb.setRandomSearchSchemaAsync("plload");
  await sprocs.init();
  const res:any = await syncFromDisk.syncOrCreateDiskToSql(coursePath, logger);
  console.error("SYNC:", res?.status, "jsonErr:", res?.hadJsonErrorsOrWarnings, "courseId:", res?.courseId);
  if (res?.status !== "complete") process.exit(2);
} catch(e){ console.error("FAILED:", e); process.exit(1); }
process.exit(0);
TS
cd /PrairieLearn/apps/prairielearn
PL_LOAD_DB="$DB" npx tsx .pl-setup-6153.ts 2>&1 | grep -vE "^\[i\] " || echo "  (testCourse sync returned non-zero)"

# --- 3. Emit the testCourse course id so the scenario can build the file_edit URL.
CID=$(psql -U postgres -d "$DB" -tAc "select id from courses where path like '%/testCourse' order by id desc limit 1")
read -r AID CIID < <(psql -U postgres -d "$DB" -tAc \
  "select a.id || ' ' || ci.id from assessments a
     join course_instances ci on ci.id=a.course_instance_id
     join courses c on c.id=ci.course_id
    where c.path like '%/testCourse' and a.tid='bigJsonEditor' limit 1")
echo "setup: testCourse course=${CID:-<none>} assessment=${AID:-<none>} course_instance=${CIID:-<none>}"
# Emit the file_edit URL for the scenario (assessment route — the route the issue uses).
URL="/pl/course_instance/${CIID}/instructor/assessment/${AID}/file_edit/courseInstances/Sp15/assessments/bigJsonEditor/infoAssessment.json"
printf '%s\n' "$URL" > /workspace/artifacts/edit_url.txt 2>/dev/null || printf '%s\n' "$URL" > /tmp/edit_url.txt

echo "setup: done"
