# Description

**What this fixes:** An unrecognized `pl-*` element now raises a clear error during question rendering (surfaced to course staff as a question Issue) instead of being silently dropped.

| Before | After |
| --- | --- |
| ![before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-2279/evidence-assets/before-silent-passthrough.jpg) | ![after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-2279/evidence-assets/after-error-panel.jpg) |
| *`<pl-nonexistent-element>` renders cleanly — no Issue, no feedback.* | *Red Issue panel: `ValueError: Unknown element: pl-nonexistent-element`.* |

**Upstream issue:** [`PrairieLearn/PrairieLearn#2279`](https://github.com/PrairieLearn/PrairieLearn/issues/2279)
closes #47

**Root cause:** In `process_element()` (`apps/prairielearn/python/prairielearn/internal/question_phases.py`), any tag not in the merged core+course `elements` map is returned unchanged — silently dropping unrecognized `pl-*` tags (typos, removed elements). (The issue names the pre-TypeScript `freeform.js`/`visitNode`; the live equivalent after the renderer rewrite is `process_element()`.)

**The change (before → after):**

```python
# before — unknown tag silently passed through
if element.tag not in elements:
    return element

# after — unknown pl-* errors during render; everything else still passes through
if element.tag not in elements:
    if phase == "render" and element.tag.startswith("pl-"):
        raise ValueError(f"Unknown element: {element.tag}")
    return element
```

**Why this is correct:**
- Only `pl-*` tags are flagged, so plain HTML and non-`pl-` course elements are untouched; `pl-`-prefixed *course* elements are in the `elements` map and pass.
- Scoped to the `render` phase on purpose: `render` uses `traverse_and_replace`, which processes parents before children and lets each element replace its own subtree, so the renderer only ever reaches a `pl-*` that genuinely has no handler. The other phases use `traverse_and_execute`, which walks *every* descendant — including "child" tags like `pl-answer` that `pl-checkbox`/`pl-multiple-choice`/`pl-drawing` consume themselves and that are never registered as standalone elements. Flagging those would break valid questions (confirmed empirically — see red-team).

**Regression check (blast radius):**
- **Changed symbol:** `process_element()` (the `replace` callback for `traverse_and_replace` / `traverse_and_execute`). Only the previously-silent "unknown tag" branch changes, and only for `render` + `pl-`-prefixed. All known elements take the unchanged path.
- **Unchanged behavior (red-team, all render clean — see image below):** valid core `pl-*` (`pl-number-input`), a `pl-`-prefixed **course** element, a non-`pl-` course element, plain HTML, and `pl-checkbox` with inner `pl-answer` children. A genuinely-unknown `pl-*` *nested* inside a passthrough parent (`pl-question-panel`) is still correctly flagged at render.
- **Neighbors (green):** `python/test/traverse_test.py` (40), `exampleCourseQuestionsComplete.test.ts` (176 — every internally-graded example question), `issues.test.ts` (6).
- **Rollout note:** turning the check on revealed that **exampleCourse itself** used dead tags that previously no-op'd silently — so this PR also cleans those up (see Testing). This is concrete evidence for the rollout concern raised in the issue thread: real courses likely contain similar dead `pl-*` usage, so this may warrant a deprecation window before enabling broadly.

![red-team: legitimate elements all render with no Issue](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-2279/evidence-assets/01-redteam-preview.jpg)

**Alternatives considered:**
- Error in *all* phases — rejected: `traverse_and_execute` visits child tags (`pl-answer`, drawing sub-elements) that have no standalone element, so it false-positives on valid questions.
- Consult the htmlmustache linter tag allowlist as the source of truth — rejected: that list conflates real elements with child sub-elements and is a linter config, not an element registry; coupling render to it is fragile and larger than necessary.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via the PrairieLearn debug harness.

# Testing

**Reproduction (before the fix):** Add a question with `<pl-nonexistent-element>` and open its preview — it renders with no Issue (before image above).

**Regression test (new):** `apps/prairielearn/python/test/question_phases_test.py`
- `test_render_raises_on_unknown_pl_element` and `..._nested_in_passthrough` — **RED on base** ("DID NOT RAISE"), **GREEN with the fix**.
- `test_render_allows_plain_html`, `test_render_allows_non_pl_custom_element`, `test_non_render_phases_ignore_unknown_pl_elements[prepare|parse|grade]` — GREEN (prove the fix does not over-flag).
- Base: 2 failed / 5 passed. With fix: 7 passed.

**Dead-tag cleanup (required for the check to pass on exampleCourse):**
- `pl-github-link` (defunct; flagged in `.htmlmustache.jsonc` with a TODO that it "no longer exists", #14201) — removed from 17 annotated demo questions and from both linter allowlists.
- `pl-hide-in-answer-panel` (typo'd alias) — replaced with `pl-hide-in-panel answer="true"` in 3 drawing demos, removed from both allowlists.

**Neighbors run in the warm container:** `traverse_test.py` (40 passed), `exampleCourseQuestionsComplete.test.ts` (176 passed), `issues.test.ts` (6 passed).
