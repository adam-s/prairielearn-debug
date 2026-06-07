# issue-12462 — fix summary

**Upstream:** https://github.com/PrairieLearn/PrairieLearn/issues/12462 — "Improve messaging for Github link on staff page" (OPEN, LOW)

**Outcome: ALREADY RESOLVED on current master** → filed a fork close-suggestion **issue** (no PR).

## What was reported
The course staff page rendered an inline link "GitHub access settings page" pointing at
`${repoPrefix}/settings/access`, with copy "To change repository permissions, go to the GitHub
access settings page." A user without repo access gets a **404** at that URL, and the copy
misleadingly implies everyone can change permissions. Reporter + maintainer both asked for
clearer messaging.

## Root cause (historical)
Pre-refactor staff page (`instructorCourseAdminStaff.html.ts` / `.ts`, added by PR #10316,
2024-08) unconditionally built and rendered:
```
githubAccessLink = `${httpPrefixForCourseRepo(course.repository)}/settings/access`
...
To change repository permissions, go to the <a href="${githubAccessLink}">GitHub access settings page</a>.
```
That link 404s for any staff member without GitHub repo access; the copy never said you need
existing access.

## Why it is already resolved
**PR #14565 "Revamp and Tanstack-ify Staff Page table" (commit `1e00357d3`, 2026-04-21)** — in
our base `e21c3f14` — rewrote the staff page to a hydrated React `StaffTable`. Its commit
message: *"remove access levels suggestions in favor of link to docs."* It:
- **Deleted** the broken `githubAccessLink = …/settings/access` and the inline
  `<a>GitHub access settings page</a>`.
- **Replaced** it with one non-broken link, `LEARN_MORE_LINK` in `StaffTable.tsx`:
  "Learn more about GitHub access and course content / student data access levels" →
  `https://docs.prairielearn.com/course/#course-staff`.
- The improved messaging now lives in that docs section and matches the maintainer's suggestion,
  and adds the "contact the repo owner / Slack #pl-help" guidance for users without access.

Grep of `apps/` confirms **no** `settings/access`, `githubAccessLink`, or "GitHub access settings
page" remains.

## Empirical proof (red↔green)
Browser scenario (`scenario.ts`) drives the staff page as Owner, opens the "Add users" dialog,
and asserts (A) no `/settings/access` and no inline "GitHub access settings page" anchor, and
(B) the docs link is present pointing to `…/course/#course-staff`.

- **GREEN on clean master**: scenario passes (1 passed). Screenshots:
  `screenshots-after-fix/01-staff-page.jpg`, `…/02-change-access-modal-docs-link.jpg`.
- **RED via in-place toggle** (Part I): temporarily re-injected the original buggy markup
  (broken `…/settings/access` link + misleading copy) into `LEARN_MORE_LINK` → scenario
  **fails**, catching both the broken URL and the anchor. Screenshot of the buggy state:
  `screenshots-before-fix/02-change-access-modal-docs-link.jpg`. Reverted immediately;
  worktree back to clean base.

The toggle pins the exact mechanism: the test goes red precisely when the broken link/copy is
present and green when it is not.

## Note on test idiom
The staff page is a hydrated React component; the GitHub-access message renders **client-side**
inside a react-bootstrap modal (the server HTML response contains none of it — verified by
curling the page: 24KB, zero occurrences). So a server-side `fetchCheerio` route test cannot
assert on it — the **Playwright scenario is the correct regression test** for this client-rendered
modal content.

## Neighbor triage
- `apps/prairielearn/src/lib/github.test.ts` — **19/19 pass**. Covers `httpPrefixForCourseRepo`
  (the helper that built the old URL; now unused by the staff page but still used by
  `courseRepoContentUrl` for the "View on GitHub" repo-content links elsewhere).
- Other `GitHubButton` consumers (course/instance/assessment settings) use `courseRepoContentUrl`
  → `…/tree/<branch>` (a valid source-view link), not a permissions link, and render `null` when
  there is no repo. Unaffected.

## Red-team (siblings)
- Repo configured vs not: the docs link is a static URL, identical regardless of `course.repository`;
  it cannot 404 the way the old per-repo `…/settings/access` link did.
- Different roles: page requires Owner; the message is purely informational and role-independent.
- Other GitHub links in the app: none build `…/settings/access`; all repo-content links go to
  `…/tree/<branch>`.

## Files
- Suspect/resolved: `apps/prairielearn/src/pages/instructorCourseAdminStaff/StaffTable.tsx`
  (`LEARN_MORE_LINK`).
- Historical: `…/instructorCourseAdminStaff/instructorCourseAdminStaff.html.ts` + `.ts`
  (removed by #14565); `apps/prairielearn/src/lib/github.ts` (`httpPrefixForCourseRepo`).

## The resolving change
`git log -S "settings/access"` → removed by `1e00357d3` "Revamp and Tanstack-ify Staff Page table
and access editing (#14565)". Originally added by `21d77c101` "Add link to GitHub access settings
from course staff page (#10316)".
