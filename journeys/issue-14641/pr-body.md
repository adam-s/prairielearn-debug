# Description

**What this fixes:** the rubric editor's **Detailed explanation** and **Grader
note** textareas now auto-resize to fit their content, instead of staying a fixed
~3 lines tall and truncating longer rubric text.

| Before — fixed height, content truncated | After — grows to fit (capped at 300px, then scrolls) |
| --- | --- |
| ![before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-14641/evidence-assets/14641-before.png) | ![after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-14641/evidence-assets/14641-after.png) |
| *60px tall; only the last lines show, the rest is hidden behind an inner scrollbar.* | *Grows with the content up to a 300px cap; longer items scroll within the textarea so the row stays a reasonable height.* |

**Upstream issue:** [`PrairieLearn/PrairieLearn#14641`](https://github.com/PrairieLearn/PrairieLearn/issues/14641)

**Root cause:** the per-item textareas in `RubricSettings.tsx` are plain
`form-control` textareas with no `rows`/auto-resize, so they keep their minimal
height regardless of content.

**The change (before → after):** add a small `AutoresizeTextarea` that mirrors the
existing auto-resize used for the manual-grading feedback box (a maintainer
suggested copying it in the issue), and use it for the two textareas:

```tsx
const RUBRIC_TEXTAREA_MAX_HEIGHT = 300;

function adjustHeightFromContent(el: HTMLTextAreaElement) {
  el.style.height = '';
  if (el.scrollHeight) {
    const style = window.getComputedStyle(el);
    const fit = el.scrollHeight + parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
    el.style.height = `${Math.min(fit, RUBRIC_TEXTAREA_MAX_HEIGHT)}px`;
    el.style.overflowY = fit > RUBRIC_TEXTAREA_MAX_HEIGHT ? 'auto' : 'hidden';
  }
}

function AutoresizeTextarea({ onInput, ...props }: ComponentProps<'textarea'>) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (ref.current) adjustHeightFromContent(ref.current); }, [props.value]);
  return <textarea ref={ref} {...props} onInput={(e) => { adjustHeightFromContent(e.currentTarget); onInput?.(e); }} />;
}
```

**Why this is correct:**
- It reuses the project's own, maintainer-endorsed auto-resize logic (single
  source of truth), keyed on the controlled `value` (resizes on mount, value
  change, and input).
- The height is **capped at 300px**; a longer rubric item scrolls within the
  textarea instead of stretching the row, so the editor stays compact and tidy.
- `AutoresizeTextarea` is a **transparent wrapper**: it spreads all props through
  to a `<textarea>` (same `name`/`value`/`onInput`/`aria-label`/`disabled`), so the
  form contract and grading behavior are unchanged — only the rendered height
  adapts.

**Empirical before/after (measured, instructor preview, headless Chromium):** a
rubric item's Detailed-explanation textarea filled with 6 lines of text:

| | rendered height | content height | behavior |
| --- | --- | --- | --- |
| before | 60px | 396px | ❌ truncated, scroll inside a tiny box |
| after | **298px** (300px cap) | 396px | ✅ grown to fit; caps + scrolls past 300px |

**Regression check (blast radius):**
- **Changed:** `RubricSettings.tsx` only — added `AutoresizeTextarea` and used it
  for the explanation + grader-note textareas. No server, SQL, or grading changes.
- **Functional behavior unchanged:** the wrapper passes every prop through; the
  hidden form fields (`rubric_item[...][explanation]` / `[grader_note]`) and submit
  flow are untouched.
- **Test:** `manualGrading.test.ts` (rubric create/edit/grade flow) passes.
- **Scope note:** left the single-line `Description` `<input>` as-is — the issue's
  "consider making Description a textarea" is an optional design change, out of scope.

- [x] I have disclosed the level of AI assistance used: **majority of
  implementation** — reproduced (measured the truncation), fixed, and re-rendered
  with Claude Code via the PrairieLearn debug harness; reviewed by @adam-s.

# Testing

**Manual verification:** the before/after above are real instructor renders of the
rubric editor with a 6-line Detailed explanation. The textarea's rendered height
goes from 60px (content 396px, truncated) to the 300px cap with a scrollbar;
shorter items grow to fit exactly, and typing continues to resize it.

**Automated:** `manualGrading.test.ts` (rubric settings + grading flow) passes.
