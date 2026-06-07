# No PR — close-suggestion only

This journey produced **no pull request**. Issue
[`PrairieLearn/PrairieLearn#12462`](https://github.com/PrairieLearn/PrairieLearn/issues/12462)
("Improve messaging for Github link on staff page") is **already resolved on current master**
(base `e21c3f14`) by **PR #14565 "Revamp and Tanstack-ify Staff Page table and access editing"
(commit `1e00357d3`)**, which removed the broken `…/settings/access` link and misleading copy
from the course staff page and replaced them with a single non-broken docs link.

There is nothing to fix, so the harness follows the **Part I "already resolved"** path: file a
fork **close-suggestion issue** (no PR) with empirical before/after proof. See
[`issue-body.md`](./issue-body.md) for the published issue and [`fix-summary.md`](./fix-summary.md)
for the full analysis (root cause, red↔green proof, neighbor triage, red-team, resolving commit).

If a maintainer wanted a regression guard (optional, suggested in the issue), the smallest
addition would be a Playwright check that opens a staff-access dialog and asserts the GitHub-access
message links to `docs.prairielearn.com/course/#course-staff` rather than a per-repo
`…/settings/access` URL — because the message renders client-side in a modal, a server-side
`fetchCheerio` route test cannot cover it.
