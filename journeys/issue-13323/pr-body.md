<!--
NOTE: This journey ended on the ALREADY-RESOLVED path (issue #13323 is fixed on master),
so NO pull request was opened. This file documents the optional, adoptable regression
test in case maintainers want to lock part (2) against future regression.
Fork issue (close-suggestion): https://github.com/adam-s/PrairieLearn/issues/55
-->

# Description

No code fix is needed — both halves of [`PrairieLearn/PrairieLearn#13323`](https://github.com/PrairieLearn/PrairieLearn/issues/13323) are already resolved on `master` (by #15012 and #13008). The only adoptable artifact is a regression test that currently has no equivalent: an e2e test asserting that the rubric **Discard changes** button reverts an edited text input.

`apps/prairielearn/src/tests/e2e/manualGradingRubricDiscard.spec.ts`:
- Creates a rubric item with a saved explanation, edits the explanation textarea, clicks Discard, and asserts the textarea reverts to the saved value (and the Save/Discard buttons re-disable).

# Testing

- **GREEN** on current `master`.
- **RED** if the explanation textarea is reverted to the pre-#13008 uncontrolled shape (`defaultValue` with no `value=`), proving the test catches the original bug: `Expected "original explanation" / Received "EDITED — should be discarded"`.
- Part (1) (no full page reload) is already covered by `manualGradingRubric.spec.ts` (added by #15012).

- [x] The majority of this change was AI-assisted.
