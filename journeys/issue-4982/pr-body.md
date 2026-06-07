# Description

**What this fixes:** uploaded file contents are no longer dumped into the `Submitted answer` column of `*_all_submissions.csv`, `*_final_submissions.csv`, and `*_best_submissions.csv` (they bloat the cell and break CSV parsing). Files remain available via the `*_files.zip` archives.

**Upstream issue:** [`PrairieLearn/PrairieLearn#4982`](https://github.com/PrairieLearn/PrairieLearn/issues/4982)
closes #20

**Root cause:** the `assessment_instance_submissions` block in `apps/prairielearn/src/pages/instructorAssessmentDownloads/instructorAssessmentDownloads.sql` selected `s.submitted_answer` raw. For file-upload questions the uploaded files live as base64 under `submitted_answer._files`, so the whole blob landed in the CSV cell. The sibling `submissions_for_manual_grading` block was already fixed for this in #2409; that fix was never applied to these three CSVs. The same query also feeds the `*_files.zip` archives (which need the files), so the fix is parameterized rather than an unconditional strip.

**The change (before → after):**

```sql
-- assessment_instance_submissions block, submitted_answer column
-- before
s.submitted_answer,
-- after
CASE
  WHEN $include_files THEN s.submitted_answer
  ELSE (s.submitted_answer - '_files')
END AS submitted_answer,
```

```ts
// instructorAssessmentDownloads.tsx
// CSV downloads (all/final/best_submissions.csv): include_files: false
// ZIP archives (all/final/best_files.zip):        include_files: true
```

This is the same pattern already used by the `submissions_for_manual_grading` block / `filesForManualGrading` ZIP.

**Observed before → after (actual downloaded CSV cell, `Submitted answer` column, for a submission carrying an uploaded `answer.pdf`):**

```
before:  {"c":16,"_files":[{"name":"answer.pdf","contents":"U0VOVElORUxfRklMRV9DT05URU5UU180OTgy"}]}
after:   {"c":18}
```

**Why this is correct:**
- `jsonb - '_files'` removes only that key. It is a no-op when the key is absent (`'{"c":16}'::jsonb - '_files'` → `{"c":16}`, verified in psql) and safe on NULL (`NULL::jsonb - '_files'` → NULL), so non-file-upload submissions are untouched.
- The ZIP archive path keeps the files because it passes `include_files: true`; the `extractFilesForSubmissions` archiver still receives `submitted_answer._files`.
- Mirrors the accepted #2409 fix, keeping a single, consistent representation across all submission exports.

**Regression check (blast radius):**
- **Changed symbol(s):** the `assessment_instance_submissions` query gains an `$include_files` param. It has exactly two consumers, both in `instructorAssessmentDownloads.tsx`: the submissions-CSV branch (now `include_files: false`) and the `*_files.zip` branch (now `include_files: true`). No other reference in the codebase.
- **Unchanged behavior:** `submissions_for_manual_grading.csv` (the #2409 fix) is not touched; its tests still pass. Non-file-upload CSV rows are byte-identical (no `_files` key to remove).
- **Red-team (siblings in the same class), all held:**
  - `all_files.zip` / `final_files.zip` / `best_files.zip` — still contain the uploaded file with correct contents (asserted in the new test).
  - Non-file-upload submission JSON — `- '_files'` is a no-op (verified in psql).
  - NULL `submitted_answer` — `- '_files'` → NULL (verified in psql).
  - Legacy v2 `fileData` — left as-is, matching the #2409 precedent.

**Alternatives considered:**
- Strip `_files` in TypeScript after the query — rejected: the value is also streamed to the ZIP archiver from the same cursor, so stripping in TS would either break the ZIP or require a second query. Parameterizing the SQL keeps one query and one source of truth, matching the existing pattern.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via the PrairieLearn debug harness; reviewed by the submitter.

# Testing

**Reproduction (before the fix):** download `*_all_submissions.csv` for an assessment with a file-upload submission; the `Submitted answer` cell contains the full base64 `_files` blob.

**Regression test added:** `apps/prairielearn/src/tests/instructorAssessmentDownloads.test.ts` (block "12b") — injects a `_files` payload into the existing submission, then asserts the three submission CSVs omit `_files`/the file contents and stay valid CSV, while the three `*_files.zip` archives still contain the file. Fails on the base branch (3 CSV assertions: "leaked the _files key"), passes with this change.
Run it: `pnpm --filter @prairielearn/prairielearn test src/tests/instructorAssessmentDownloads.test.ts`

**Observed result:** base → 3 failed / AFTER fix → 107 passed (was 100; +7 new).

**Neighbors:** the full `instructorAssessmentDownloads` suite (instances, instance_questions, manual-grading CSV, group-work downloads, "download every file") still passes.

**Manual verification:** as instructor, Assessment → Downloads → download `*_all_submissions.csv` for an assessment containing a `pl-file-upload` submission; the `Submitted answer` column no longer contains file data, and `*_all_files.zip` still contains the uploaded files.
