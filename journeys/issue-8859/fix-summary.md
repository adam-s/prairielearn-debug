# Fix summary — issue #8859: Do not expose students to variants with mustache errors

## Root cause (one sentence)
`execTemplate` in `apps/prairielearn/src/question-servers/freeform.ts` renders
`question.html` with `mustache.render`, which silently substitutes any missing
variable with the empty string, so an interpolation tag referencing a
non-existent `data` variable produces a malformed variant with no error logged
or surfaced to the instructor.

## Fix
A `mustache.Writer` subclass (`MissingTrackingMustacheWriter`) records the names
of *interpolation* tags (`{{x}}`, `{{{x}}}`, `{{&x}}`) whose value resolves to
`null`/`undefined`, and `processQuestionHtml` records a **non-fatal**
`CourseIssueError` listing them during the `render` phase. Non-fatal => logged
and surfaced to instructors via the existing course-issue path, but the variant
is not broken (safe, incremental rollout — exactly the first step maintainers
agreed on in the issue thread).

Detection is deliberately scoped to avoid regressing two established idioms:
1. Section / inverted-section tags (`{{#x}}`, `{{^x}}`) — only the interpolation
   writer methods are hooked, so a missing key used as a falsy conditional is
   never flagged.
2. Per-answer submission/grading dictionaries (`submitted_answers`,
   `raw_submitted_answers`, `format_errors`, `feedback`, `partial_scores`,
   `correct_answers`) — members of these are legitimately empty before a
   submission, so references into them are excluded (`OPTIONAL_DATA_CONTAINERS`).

## Files changed
- `apps/prairielearn/src/question-servers/freeform.ts` (+90/-3): detection writer,
  `renderQuestionTemplate` helper (exported for tests), wiring in
  `processQuestionHtml`.
- `apps/prairielearn/src/question-servers/freeform.test.ts` (new): 8 unit tests.

## Before → after (code)
```ts
// before
async function execTemplate(htmlFilename, data) {
  const rawFile = await fs.readFile(htmlFilename, { encoding: 'utf8' });
  const html = mustache.render(rawFile, data);   // missing vars silently -> ''
  return markdown.processQuestion(html);
}
// after: render via a Writer that records missing interpolation vars, and the
// caller records a non-fatal course issue listing them during `render`.
```

## Why it's correct
Mustache's `escapedValue`/`unescapedValue` are the only methods that emit an
interpolated value (sections go through `renderSection`/`renderInverted`); they
already skip when the value `!= null`, so hooking exactly those two and checking
`context.lookup(name) == null` flags precisely the references that render as an
empty string — no more, no less. Output is byte-for-byte unchanged.

## Evidence
- Regression test RED on base behavior (3/6 detection tests fail), GREEN with fix
  (8/8). See PR.
- Neighbors GREEN: `exampleCourseQuestions.test.ts` (65), `mustache.test.ts` (14),
  `user-context.test.ts` (9), `courseElementExtension.test.ts` (7).
- Browser before/after screenshots:
  `/tmp/prairielearn-debug/issue-8859/screenshots/{before,after}/01-student-view-question.jpg`.

## Blast radius
`execTemplate` is the only caller of `renderQuestionTemplate`; its return shape
changed from `Promise<string>` to `Promise<{ html, missingVariables }>` and its
sole caller (`processQuestionHtml`) was updated. No SQL changed (no query-perf
audit needed). The only behavioral change is an additional non-fatal course issue
on the render phase when a genuine missing interpolation variable is found.
