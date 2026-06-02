# Manual grading rubric settings refresh the page on save

## Problem

On the **manual grading** page, when an instructor saves the **rubric settings**, the whole page
**refreshes** (a full reload). That's a poor experience — the instructor loses their place and any
in-progress context on the page.

## Expected

Saving the rubric settings should **not** trigger a full page reload. The save should apply and the
relevant parts of the UI should update **in place**, the way other actions on the manual-grading
pages already behave.

## Reproduce

1. As an instructor, open an assessment's **Manual Grading** page for a question.
2. Open the **rubric settings**, and make a change (e.g. add or edit a rubric item).
3. **Save.** The entire page reloads instead of updating in place.
