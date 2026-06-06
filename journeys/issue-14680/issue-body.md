### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#14680`](https://github.com/PrairieLearn/PrairieLearn/issues/14680)

**Summary:** When creating content whose long name (title) duplicates an existing one but whose short name (TID) is unique, the unique short name is wrongly given a `_n` suffix.

**Affected area:** content creation (assessment / course instance) — the unique-name logic in `getUniqueNames`.

**Steps to reproduce:**
1. Have an assessment titled "Homework 2" with TID "hw2".
2. Create another titled "Homework 2" but with a unique TID "hw3".
3. The title correctly becomes "Homework 2 (2)", but the TID wrongly becomes "hw3_2".

**Expected:** the unique TID "hw3" stays unchanged; only the duplicated title gets "(2)".

**Actual:** the TID becomes "hw3_2".

**Environment:** reproduced on current master; pure-function logic in `apps/prairielearn/src/lib/editorUtil.shared.ts`.
