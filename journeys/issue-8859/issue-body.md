### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#8859`](https://github.com/PrairieLearn/PrairieLearn/issues/8859)

**Summary:** When a `question.html` Mustache interpolation tag references a variable that does not exist in the question's `data`, Mustache silently renders it as an empty string, so the student is shown a malformed variant with no error logged or surfaced to the instructor.

**Affected area:** Freeform (v3) question rendering — `question.html` Mustache templating (instructor question preview and the student question view).

**Steps to reproduce:**
1. Create a v3 question whose `question.html` interpolates `{{params.country}}` and `{{params.population}}`, but whose `server.py` `generate()` never sets those params.
2. Open the question preview (or view it as a student in an assessment).
3. Observe the question renders as "The capital of  has a population of  people." — the missing variables are silently blanked.

**PrairieLearn URL (if applicable):** `/pl/course/:id/question/:question_id/preview`

**Expected:** A template that references a non-existent variable should be treated like other question errors — logged and surfaced to the instructor (the "broken variant" / error flow described in the issue) — not silently shown to students.

**Actual:** The reference renders as an empty string; nothing is logged and no course issue is recorded.

**Environment:** reproduced on `master` (base `e21c3f14`) via the PrairieLearn debug harness · persona: instructor (preview renders the same HTML a student sees) · Mustache 4.2.0.
