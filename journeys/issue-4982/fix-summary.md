# Fix summary — issue-4982: PDF submissions break _all_submissions.csv

Upstream issue: https://github.com/PrairieLearn/PrairieLearn/issues/4982 (OPEN, no PR)

## Root cause
The `assessment_instance_submissions` query block in
`instructorAssessmentDownloads.sql` selected `s.submitted_answer` **raw**. That
column is the data source for `*_all_submissions.csv`, `*_final_submissions.csv`,
and `*_best_submissions.csv`. For file-upload questions the uploaded file
contents live as base64 under `submitted_answer._files`, so the whole blob got
dumped into the `Submitted answer` CSV cell — bloating it and breaking CSV
parsing (Excel / `cut`). The sibling `submissions_for_manual_grading` block was
already fixed for exactly this in issue #2409; that fix was never applied here.

The same query also feeds the `*_files.zip` archives, which genuinely need the
files — so the fix is parameterized, not an unconditional strip.

## Fix (worktree)
- `instructorAssessmentDownloads.sql` — `assessment_instance_submissions` block:
  ```sql
  -- before
  s.submitted_answer,
  -- after
  CASE WHEN $include_files THEN s.submitted_answer
       ELSE (s.submitted_answer - '_files') END AS submitted_answer,
  ```
  (mirrors the #2409 pattern already used by `submissions_for_manual_grading`)
- `instructorAssessmentDownloads.tsx` — pass `include_files: false` from the 3
  CSV downloads and `include_files: true` from the 3 `*_files.zip` archives.

## Why correct
`jsonb - '_files'` removes only that key; it is a no-op when the key is absent
(verified: `'{"c":16}'::jsonb - '_files'` → `{"c":16}`) and safe on NULL
(`NULL::jsonb - '_files'` → NULL). So non-file-upload submissions are untouched.
The ZIP archive path keeps the files because it passes `include_files: true`.

## Blast radius (callers traced)
`sql.assessment_instance_submissions` has exactly two consumers, both in
`instructorAssessmentDownloads.tsx`: the CSV branch (now `false`) and the ZIP
branch (now `true`). No other reference. The new `$include_files` param is the
only addition.

## Empirical before/after (actual CSV artifact)
`Submitted answer` cell for a submission carrying an uploaded `answer.pdf`:
- BEFORE: `{"c":16,"_files":[{"name":"answer.pdf","contents":"U0VOVElO…"}]}`
- AFTER:  `{"c":18}`
Artifacts: /tmp/prairielearn-debug/issue-4982/artifacts/{BEFORE,AFTER}-*_submissions.csv

## Regression test (PL idiom)
`apps/prairielearn/src/tests/instructorAssessmentDownloads.test.ts`, block "12b":
injects a `_files` payload into the existing submission, then asserts:
- the 3 submission CSVs do NOT contain `_files` / the file contents, stay valid CSV;
- the 3 `*_files.zip` archives DO still contain the file with correct contents.
Result: RED on base (3 CSV assertions fail with "leaked the _files key"),
GREEN with fix. Full file: 107/107 pass (was 100; +7 new).

## Red-team (siblings, all held)
- ZIP archives (all/final/best_files.zip): still contain the file — PASS.
- submissions_for_manual_grading.csv (#2409): untouched, still PASS.
- Non-file-upload submission JSON: `- '_files'` is a no-op — verified in psql.
- NULL submitted_answer: `- '_files'` → NULL — verified in psql.
- Legacy v2 `fileData`: left as-is, matching the #2409 precedent (single source of truth).
