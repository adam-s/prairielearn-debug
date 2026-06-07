# Description

**What this fixes:** On the instructor grading-job page, the "Downloads" and "Job Output" card headers are now semantic `<h2>` headings instead of plain `<div>` text, so screen-reader users can navigate to those page regions by heading.

| Before | After |
| --- | --- |
| ![before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-10447/evidence-assets/before.jpg) | ![after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-10447/evidence-assets/after.jpg) |
| *Card headers render the same, but only "Grading Job 1" is a heading; "Downloads" and "Job Output" are plain `<div>` text. Heading outline: `[h1]`.* | *Visually identical; "Downloads" and "Job Output" are now `<h2>`. Heading outline: `[h1, h2, h2]`.* |

**Upstream issue:** [`PrairieLearn/PrairieLearn#10447`](https://github.com/PrairieLearn/PrairieLearn/issues/10447)
closes #122

**Root cause:** `apps/prairielearn/src/pages/instructorGradingJob/instructorGradingJob.html.ts` predates the #10483 "Add semantic headings to pages with multiple cards" sweep and was not updated, so two of its three card headers render as non-heading `<div>`s (`Downloads` at ~L100, `Job Output` at ~L174). The page's rendered heading outline is `["h1: Grading Job N"]` — the two sections are unreachable by heading navigation.

**The change (before → after):**

```ts
// before — card headers are plain <div> text (no heading element)
<div class="card-header bg-primary text-white">Downloads</div>
...
<div class="card-header bg-primary text-white">Job Output</div>

// after — each card header is an <h2>, matching the idiom #10483 applied elsewhere
<div class="card-header bg-primary text-white">
  <h2>Downloads</h2>
</div>
...
<div class="card-header bg-primary text-white">
  <h2>Job Output</h2>
</div>
```

**Why this is correct:**
- It mirrors the standard #10483 established for multi-card pages (e.g. `courseSyncs.html.ts`, `instructorAssessmentInstance.html.tsx`: a `<div class="card-header">` wrapping an `<h2>`). The first card on this same page already wraps its title in `<h1>`, so the page now has a clean `h1 → h2, h2` outline: exactly one `h1`, no skipped levels.
- Semantics-only: the heading text and styling are unchanged. Before/after screenshots are visually identical (the card headers render at the same size).

**Regression check (blast radius):**
- **Changed symbol(s):** `InstructorGradingJob` render in `instructorGradingJob.html.ts` — two `card-header` `<div>`s now wrap their text in `<h2>`. No other file, the controller (`instructorGradingJob.ts`), or the SQL changed.
- **Unchanged behavior:** the first card header (the page `<h1>`, ~L52) is left as-is; the table/markup/data are untouched.
- **Not touched:** the grading-job download/output logic, access control, and S3 file routes — the change is purely the heading wrappers.
- **Red-team (siblings in the same class):** verified no other plain-text `card-header` remains on the page; the rendered outline is exactly `[h1, h2, h2]` (one h1, two h2, no skipped levels), confirmed both in the component test and on the live page.

**Scope:** This fixes one concrete page the #10483 sweep missed. The issue's broader goal (a standardized construction across *all* pages) is a larger audit and a reasonable follow-up.

**Alternatives considered:**
- Add explicit classes to the `<h2>` (e.g. `h5 mb-0`) to pin sizing — unnecessary: the sibling pages use a bare `<h2>` and the before/after screenshots show no visual change, so a bare `<h2>` is the consistent, minimal choice.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via the PrairieLearn debug harness.

# Testing

**Reproduction (before the fix):** Render the instructor grading-job page; its `main` heading outline is `["h1: Grading Job 1"]` — "Downloads" and "Job Output" have no heading element.

**Regression test added:** `apps/prairielearn/src/pages/instructorGradingJob/instructorGradingJob.test.ts` — renders the page component directly (same idiom as `authLogin.test.ts`) and asserts exactly one `<h1>`, that "Downloads"/"Job Output" are heading elements, and that the outline is `[1, 2, 2]` with no skipped levels. Fails on the base branch (outline `[1]`), passes with this change.

**Empirical before/after (heading outline of the live rendered page):**
- before: `["h1: Grading Job 1"]`
- after:  `["h1: Grading Job 1", "h2: Downloads", "h2: Job Output"]`

**Neighbors:** the accessibility suite (`src/tests/accessibility/index.test.ts`), which renders this page through axe-core + html-validate, passes — the added `<h2>`s introduce no validation or accessibility violation.

**Manual verification:** As an instructor, open a grading-job page and navigate by heading (or inspect the DOM) — the three card sections are now reachable as `h1`/`h2`/`h2`. The before/after screenshots above show no visual change.
