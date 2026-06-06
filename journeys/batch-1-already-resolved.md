# Batch 1 — all three ALREADY-RESOLVED on current master (close-suggestions + regression tests)

Prep agents (Docker-free) investigated #3351, #9291, #6769. All three are resolved on
`origin/master` by 2024 refactors. Deliverable per the policy: a fork **close-suggestion
issue** + a red↔green regression test that locks the fix in. Orchestrator TODO: verify each
test green-on-master + red-on-toggle via the single Docker slot, then file the issue (and
optionally a test-only PR).

NOTE: agents read PL_MAIN @ local master `813d817bf` (was 50 behind `origin/master`
`e21c3f143`); FF aborted — diagnose before batch 2. Conclusions unaffected (all resolving
commits are 2024, in both).

---

## #3351 — manual-grading files ZIP named everything `null` for users with no UIN
- RESOLVED BY: #10950 (`b7dc337ad`, 2024-12) — moved filename building from NULL-propagating SQL `||` to TS `[row.uid, row.uin].join('_')` + a `makeFilename` null guard. Confirmed on origin/master at `instructorAssessmentDownloads.tsx:339`.
- TEST: `apps/prairielearn/src/pages/instructorAssessmentDownloads/instructorAssessmentDownloads.test.ts` (pure-fn). Requires a one-word `export` on `extractFilesForManualGrading`.
  - Asserts: null-`uin` row → filename is a real string (never `"null"`, includes uid, ends `.py`); a file with `name:null` → `filename:null` (archive skips it).
  - TOGGLE to prove red: drop the `makeFilename` null guard / revert join to null-concat → first assertion fails.
- NEIGHBORS: `tests/instructorAssessmentDownloads.test.ts`, `tests/manualGradingExport.test.ts`.
- ISSUE BODY: "Appears resolved: manual-grading ZIP no longer names files null for UIN-less students" — root cause (SQL `||` returns NULL if any operand NULL → `prefix + null` → literal "null" → files overwrite), resolution (#10950 TS join), proof (test green on master, red on toggle). Suggest close as resolved by #10950.

## #9291 — submitting to a broken variant showed a raw 500
- RESOLVED BY: #9599 (`94c03c70d`, 2024-03) — `if (variant.broken_at) throw new HttpStatusError(403, 'Cannot submit to a broken variant')` in `lib/question-submission.ts:74-83` (single student-submission entry). Defense-in-depth: `lib/grading.ts:109` (400) + `freeform.ts:1690` (raw). 
- TEST: `apps/prairielearn/src/tests/brokenVariantSubmission.test.ts` (route; helperServer+fetchCheerio). Student loads `partialCredit1` variant → instructor `reset_question_variants` → student grade-POSTs the STALE `__variant_id` → assert 403 + body includes "broken".
  - TOGGLE: remove the `question-submission.ts` `broken_at` guard → response becomes 400 ("Variant is broken", from grading.ts); remove that too → 500 (freeform). Either flips test red.
- NEIGHBORS: `tests/instructorBreakVariants.test.ts`, `tests/homework.test.ts`.
- RESIDUAL (not the bug): #9291 also *suggests* redirect-to-fresh-variant + flash (UX nicety) — unimplemented; that's a feature, distinct from the resolved raw-error. Issue likely open only because #9599 didn't link it.
- ISSUE BODY: "Appears resolved: submitting to a broken variant now returns a graceful 403, not a 500" — cite guard + commit, red↔green proof, separate the residual UX facet. Suggest close (or relabel as UX enhancement).

## #6769 — bad instance state (Homework→Exam, NULL points_list) crashed the render
- RESOLVED BY: #10030 (`9103950d8`, 2024-06) — EJS exam points partials → TSX with optional chaining: `points_list_original?.[…] ?? 0`, `points_list?.map(…)` at `studentAssessmentInstance/components/QuestionTableBody.tsx:184-189` (mirrored `components/QuestionScore.tsx:149-154`, `QuestionContainer.tsx:817-819`). Data state still reachable (columns never made NOT NULL) → resolved-by-guard.
- TEST: `apps/prairielearn/src/tests/assessmentTypeChangeRender.test.ts` (+ `.test.sql`). Create Homework instance (`hw3-partialCredit`) → `UPDATE assessments SET type='Exam'` + `UPDATE instance_questions SET points_list=NULL, points_list_original=NULL` → GET instance page → assert 200 (was 500).
  - TOGGLE: `QuestionTableBody.tsx:184/187` `?.`→ raw index → test red.
- NEIGHBORS: `tests/exam.test.ts`, `tests/homework.test.ts`.
- ISSUE BODY: "Appears resolved: Homework→Exam type change no longer crashes the instance render" — root cause (NULL points_list read by Exam branch), resolution (#10030 optional chaining), red↔green proof. Suggest close as resolved by #10030.

---

## Curate (REFLECT proposals — evaluate AFTER verifying, fold into Part I, keep lean)
- #6769: confirm already-resolved via the **resolving-commit diff** (`git log -S '<faulty token>'` → read the before→after at the crash site) + check the **triggering data state is still reachable** (resolved-by-guard vs resolved-by-prevention). [strongest — concrete method]
- #9291: pin resolution to the **specific defect class named in the report**; separate any residual *enhancement* facet from the resolved *bug*. [valuable given the open-for-a-different-facet pattern]
- #3351: when a fix crosses a language boundary, verify null/coercion semantics differ (SQL `||` NULL-propagates vs JS `join`/template coercion). [narrower bug-class]
→ Likely fold #6769 + #9291 into one tight Part I addition; #3351 optional.

## Strategic
4/4 older issues already-resolved. PIVOT batch 2 to **2024-25 issues** (genuinely open → real fix PRs). Candidates to vet: #14506 (rubric, React), #13608 (Issues crash, server+Zod — BLIND double-up), #5090, #11185, #9361.
