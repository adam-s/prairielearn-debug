# Description

**What this fixes:** A `question.html` Mustache tag that interpolates a variable which does not exist in `data` is no longer silently blanked — it now records a (non-fatal) course issue so the error is logged and surfaced to the instructor instead of being shown to students.

| Before | After |
| --- | --- |
| ![before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-8859/evidence-assets/8859-before.jpg) | ![after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-8859/evidence-assets/8859-after.jpg) |
| *Question renders "The capital of&nbsp;&nbsp;has a population of&nbsp;&nbsp;people." — the missing `{{params.country}}` / `{{params.population}}` are silently blanked; no error.* | *A course issue is recorded and surfaced ("Issues 1" badge + red Issue panel) naming the missing variables; the author is told the question is broken.* |

**Upstream issue:** [`PrairieLearn/PrairieLearn#8859`](https://github.com/PrairieLearn/PrairieLearn/issues/8859)
closes #32

**Root cause:** `execTemplate` in `apps/prairielearn/src/question-servers/freeform.ts` rendered `question.html` with `mustache.render(rawFile, data)`. Mustache's default behavior renders a reference to a missing key as the empty string, so an interpolation tag referencing a non-existent `data` variable produced a malformed variant with no signal to the author.

**The change (before → after):**

```ts
// before
async function execTemplate(htmlFilename, data) {
  const rawFile = await fs.readFile(htmlFilename, { encoding: 'utf8' });
  const html = mustache.render(rawFile, data);   // missing vars silently -> ''
  return markdown.processQuestion(html);
}

// after — render through a Writer that records interpolation tags whose value
// is null/undefined; processQuestionHtml() records a non-fatal course issue
// listing them during the `render` phase.
class MissingTrackingMustacheWriter extends mustache.Writer {
  missing = new Set<string>();
  private track(token, context) {
    const name = token[1];
    if (!isOptionalDataReference(name) && context.lookup(name) == null) this.missing.add(name);
  }
  escapedValue(token, context, config)  { this.track(token, context); return super.escapedValue(token, context, config); }
  unescapedValue(token, context)        { this.track(token, context); return super.unescapedValue(token, context); }
}
```

**Why this is correct:**
- Only `escapedValue`/`unescapedValue` emit an interpolated value (sections go through `renderSection`/`renderInverted`), and they already skip when the value `!= null`. Hooking exactly those two and checking `context.lookup(name) == null` flags precisely the references Mustache renders as an empty string — the rendered HTML is byte-for-byte unchanged.
- It is **non-fatal** by design: this matches the incremental rollout the maintainers agreed on in the issue thread ("just silently log errors for a while to see how many there are") — instructors are notified, but no existing variant is broken.
- It deliberately preserves the two idioms the thread flagged as load-bearing: (1) section / inverted-section conditionals over a missing key (`{{#x}}`, `{{^x}}`) are never touched; (2) members of the per-answer submission/grading dictionaries (`submitted_answers`, `raw_submitted_answers`, `format_errors`, `feedback`, `partial_scores`, `correct_answers`) are excluded, since they are legitimately empty before a submission and are routinely interpolated directly.

**Regression check (blast radius):**
- **Changed symbol(s):** `execTemplate` (return type `Promise<string>` → `Promise<{ html, missingVariables }>`). Its only caller is `processQuestionHtml` (same file), updated to destructure the new shape and push the course issue. New helper `renderQuestionTemplate` is exported solely for unit testing.
- **Unchanged behavior:** section/inverted idioms and optional submission/grading containers are explicitly excluded; empty-string / `0` / `false` values are not flagged (they are present). Covered by the new unit tests and by `exampleCourseQuestions.test.ts` (all 65 questions green).
- **Not touched:** `safeMustacheRender` (`lib/mustache.ts`, used for rubric items) and the Python/Chevron element rendering path — out of scope; this issue is about `question.html` interpolation.
- **Red-team (siblings in the same class):** verified that `{{submitted_answers.c}}`, `{{format_errors.c}}`, `{{feedback.c}}`, `{{correct_answers.c}}` are NOT flagged; `{{#flag}}…{{/flag}}` / `{{^flag}}…{{/flag}}` over a missing key are NOT flagged; list iteration `{{#items}}{{name}}{{/items}}` is NOT flagged; while `{{params.country}}` (a typical author typo) IS flagged.

**Alternatives considered:**
- Hard-fail (broken variant) on any missing key — rejected: breaks the section idiom and every question that interpolates pre-submission answer fields (confirmed by `demo/custom/gradeFunction` in `exampleCourseQuestions.test.ts`). Non-fatal logging is the agreed first step and can be promoted later (e.g. a per-question opt-in flag).

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via the PrairieLearn debug harness.

# Testing

**Reproduction (before the fix):** with the repro question above, the instructor preview renders the blanked text and records no course issue (see "Before" screenshot).

**Regression test added:** `apps/prairielearn/src/question-servers/freeform.test.ts` — 8 tests covering: a missing `params.*` interpolation is reported; `{{{x}}}`/`{{&x}}` reported; `null` treated as missing; present values (incl. `''`/`0`/`false`) not reported; section/inverted idioms not reported; list iteration not reported; optional submission/grading containers not reported. The detection tests fail on base behavior (mustache's silent drop) and pass with this change.
Run it: `pnpm --filter @prairielearn/prairielearn test apps/prairielearn/src/question-servers/freeform.test.ts`

**Neighbors (all green):** `exampleCourseQuestions.test.ts` (65), `lib/mustache.test.ts` (14), `question-servers/user-context.test.ts` (9), `courseElementExtension.test.ts` (7).

**Manual verification:** instructor → a course question → Preview, for a question whose `question.html` references a param `generate()` never sets: the "Issues" badge increments and a red Issue panel names the missing variable(s) (see "After" screenshot).
