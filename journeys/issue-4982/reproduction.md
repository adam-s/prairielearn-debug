# issue-4982: PDF submissions break _all_submissions.csv

Source: https://github.com/PrairieLearn/PrairieLearn/issues/4982

## Problem
For file-upload questions, the raw uploaded file contents (base64) are embedded
under the `_files` key of `submitted_answer` and dumped verbatim into the
`Submitted answer` column of `_all_submissions.csv`, `_final_submissions.csv`,
and `_best_submissions.csv`. Large/encoded blobs blow up the cell and break the
CSV for Excel / Linux `cut`. The same problem was already fixed for
`_submissions_for_manual_grading.csv` in issue #2409, but that fix was never
applied to these three CSVs.

## Reproduce
1. Instructor downloads `*_all_submissions.csv` (or final/best) for an assessment
   that contains a file-upload (`pl-file-upload`) question with at least one
   student file submission.
2. Open the CSV; the `Submitted answer` cell contains the full base64 file
   contents under `_files`.

## Expected vs Actual
- Expected: the `Submitted answer` column omits the `_files` payload (files are
  available separately via `*_files.zip`); CSV stays well-formed. Mirrors #2409.
- Actual: full `_files` base64 blob is embedded in the cell.

## Root-cause hypothesis
SQL. The `assessment_instance_submissions` BLOCK in
`apps/prairielearn/src/pages/instructorAssessmentDownloads/instructorAssessmentDownloads.sql`
selects `s.submitted_answer` RAW (line ~233), unlike the
`submissions_for_manual_grading` BLOCK which strips it via
`CASE WHEN $include_files THEN s.submitted_answer ELSE (s.submitted_answer - '_files') END`
(lines ~170-173, the #2409 fix). The SAME query is reused for both the 3 CSVs
(want files stripped) and the 3 `*_files.zip` archives (need files), so the fix
must be parameterized by `$include_files` — false for CSV, true for ZIP — exactly
like the manual-grading block.

Ring-0 suspect file(s):
- apps/prairielearn/src/pages/instructorAssessmentDownloads/instructorAssessmentDownloads.sql (the BLOCK)
- apps/prairielearn/src/pages/instructorAssessmentDownloads/instructorAssessmentDownloads.tsx (callers: CSV vs ZIP)

## Issue body
```
This is the same issue as #2409 (which was resolved) except with the other submissions CSVs: all_submissions, final_submissions, and best_submissions.

Briefly, it would be better if the file data from file-upload questions was removed from the CSVs.  The data is not helpful in this context, the files can be found elsewhere, and including the files breaks the format of a CSV (at least according to MS Excel and Linux cut).

I suggest that the same fix as applied in the mentioned issue be applied to all of the CSVs above.
```
