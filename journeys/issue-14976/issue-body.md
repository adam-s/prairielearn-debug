### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#14976`](https://github.com/PrairieLearn/PrairieLearn/issues/14976)

**Summary:** Once a course is fully set up, the "Getting Started" checklist (every task complete) keeps showing — both the checklist page and the SideNav "Getting Started" tab. It should auto-dismiss.

**Affected area:** instructor → course admin → Getting Started.

**Steps to reproduce:**
1. A real course with the checklist enabled that has at least one question, one course instance, and one assessment (the "Add course staff" task is explicitly optional).
2. As an instructor, open course admin → Getting Started.
3. Every required task is checked off, but the checklist and its nav tab are still shown.

**Expected:** a completed checklist auto-dismisses (and its nav tab disappears).

**Actual:** it stays until the instructor clicks "Dismiss".

**Environment:** reproduced on `origin/master` (e21c3f143) · instructor · Chromium. A fix with a red→green e2e test is in the linked PR.
