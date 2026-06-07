# issue-2279 — Throw an error on unrecognized pl-* elements

## Outcome
FIXED. An unrecognized `pl-*` element now raises during the `render` phase
(surfaced to course staff as a question Issue) instead of silently passing
through. Verified empirically (before/after screenshots + red→green tests).

## Root cause
In the Python question processor `process_element()`
(`apps/prairielearn/python/prairielearn/internal/question_phases.py`), any tag
not found in the merged core+course `elements` map was returned unchanged:

```python
if element.tag not in elements:
    return element
```

This silently dropped unrecognized `pl-*` tags (typos, removed elements),
producing a broken question with no feedback. (The issue references the
pre-TypeScript `freeform.js` / `traverseQuestionAndExecuteFunctions` /
`visitNode`; the live equivalent after the renderer rewrite is
`process_element()`.)

## Fix
Only during the `render` phase, raise on a `pl-`-prefixed tag that is not a
known element:

```python
if element.tag not in elements:
    if phase == "render" and element.tag.startswith("pl-"):
        raise ValueError(f"Unknown element: {element.tag}")
    return element
```

**Why scoped to `render`:** `render` uses `traverse_and_replace`, which processes
parents before children and lets each element replace its own subtree — so the
renderer only ever reaches a `pl-*` tag that genuinely has no handler. The other
phases (`prepare`/`parse`/`grade`/`file`) use `traverse_and_execute`, which walks
*every* descendant node, including "child" tags such as `pl-answer` that a parent
element (`pl-checkbox`, `pl-multiple-choice`, `pl-drawing`, …) consumes itself at
render and that are never registered as standalone elements. Flagging those would
break valid questions (empirically confirmed during red-team).

## Blast radius / cleanup (intent-preserving neighbor fix)
Enabling the error revealed that **PrairieLearn's own exampleCourse used dead
`pl-*` tags** that previously no-op'd silently — exactly the rollout risk the
maintainers raised in the issue thread. Cleaned up so the platform course is
consistent with the new invariant:
- `pl-github-link` (defunct, 17 annotated demo questions; flagged in
  `.htmlmustache.jsonc` with a TODO that it "no longer exists", #14201) — removed.
- `pl-hide-in-answer-panel` (typo'd alias, 3 drawing demos) — replaced with the
  real `pl-hide-in-panel answer="true"`.
- Both removed from the linter allowlists (`htmlMustacheConfig.ts` +
  `.htmlmustache.jsonc`) to keep a single source of truth.

## Empirical evidence
- BEFORE: `screenshots/before-silent-passthrough.jpg` — question with
  `<pl-nonexistent-element>` renders cleanly, NO Issue.
- AFTER: `screenshots/after-error-panel.jpg` — red Issue panel,
  `ValueError: Unknown element: pl-nonexistent-element`.
- Nested case: `screenshots/01-nested-bogus.jpg` — unknown `pl-*` nested inside a
  passthrough parent is also flagged at render.
- Red-team: `screenshots/01-redteam-preview.jpg` — valid core `pl-*`, a
  `pl-`-prefixed COURSE element, a non-`pl-` course element, plain HTML, and
  `pl-checkbox` with inner `pl-answer` children ALL render with no Issue.

## Tests (red→green)
New `apps/prairielearn/python/test/question_phases_test.py` (7 tests):
- `test_render_raises_on_unknown_pl_element` — RED on base, GREEN with fix.
- `test_render_raises_on_unknown_pl_element_nested_in_passthrough` — RED→GREEN.
- `test_render_allows_plain_html`, `..._allows_non_pl_custom_element` — GREEN both.
- `test_non_render_phases_ignore_unknown_pl_elements[prepare|parse|grade]` — GREEN
  (the inner-element safety guarantee).

Base (fix reverted): 2 failed ("DID NOT RAISE"), 5 passed.
With fix: 7 passed.

## Neighbors (all green)
- `apps/prairielearn/python/test/traverse_test.py` — 40 passed.
- `apps/prairielearn/src/tests/exampleCourseQuestionsComplete.test.ts` — 176
  passed (every internally-graded exampleCourse question renders cleanly; this is
  what surfaced and then validated the dead-tag cleanup).
- `apps/prairielearn/src/tests/issues.test.ts` — 6 passed.

## Files changed
- `apps/prairielearn/python/prairielearn/internal/question_phases.py` (fix)
- `apps/prairielearn/python/test/question_phases_test.py` (new test)
- `apps/prairielearn/src/lib/htmlMustacheConfig.ts` (drop 2 dead tags)
- `.htmlmustache.jsonc` (drop 2 dead tags)
- 20 `exampleCourse/questions/demo/**/question.html` (dead-tag cleanup)
