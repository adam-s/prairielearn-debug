# issue-12462: Improve messaging for Github link on staff page

Source: https://github.com/PrairieLearn/PrairieLearn/issues/12462

## Problem
The course **staff page** rendered an inline link "GitHub access settings page" →
`${repoPrefix}/settings/access`, under copy "To change repository permissions, go to the
GitHub access settings page." For a user without repository access that GitHub URL **404s**,
and the copy implies everyone can change permissions (misleading — the reporter and maintainer
both noted this).

## Reproduce (the reported flow)
1. Course staff page (`/pl/course_instance/:id/instructor/course_admin/staff`).
2. Open a staff access action (per-row "Change access", bulk edit, or "Add users").
3. Observe the GitHub access message / link at the foot of the dialog.

## Expected vs Actual
- Expected: messaging that makes clear you need *existing* repo access, and what to do if you
  don't (the maintainer suggested: "If you already have repository access, you can change
  repository permissions on the GitHub access settings page.").
- Actual (as reported, 2025-07): a hard `…/settings/access` link that 404s for users without
  access, plus unconditional "go to the GitHub access settings page" copy.

## Root-cause hypothesis
Frontend / messaging. The staff page unconditionally rendered a permissions link + copy that
only works for users who already have GitHub repo access.

Ring-0 suspect file(s):
- `apps/prairielearn/src/pages/instructorCourseAdminStaff/StaffTable.tsx` (current staff page;
  the GitHub-access message lives in `LEARN_MORE_LINK`).
- Historically: `instructorCourseAdminStaff.html.ts` + `.ts` (pre-refactor) built
  `githubAccessLink = ${httpPrefixForCourseRepo(repo)}/settings/access`.

## Resolution status — ALREADY RESOLVED on current master (base e21c3f14)
The defect was fixed by **PR #14565 "Revamp and Tanstack-ify Staff Page table" (1e00357d3,
2026-04-21)**, which is in our base. That PR:
- **Removed** the broken `githubAccessLink = ${repoPrefix}/settings/access` and the inline
  `<a>GitHub access settings page</a>` from the staff page (commit message: "remove access
  levels suggestions in favor of link to docs").
- **Replaced** it with a single, non-broken link "Learn more about GitHub access and course
  content / student data access levels" → `https://docs.prairielearn.com/course/#course-staff`.
- The improved messaging now lives in the docs section, which reads exactly as the maintainer
  suggested and goes further: "Course content and student data access roles do not affect
  access to the course's Git repository. To change repository permissions, visit the GitHub
  access settings page for the course. If you require access to the Git repository, contact the
  owner of that repository. If you are an owner and do not have GitHub access, contact us on
  Slack in #pl-help."

No `settings/access` link, misleading copy, or `githubAccessLink` remains anywhere in `apps/`.

## Issue body
```
### Details

Upon setting up my new course, I noticed that the link from the settings page to Github settings
is broken (https://github.com/PrairieLearn/pl-uiuc-info102/settings/access).

[screenshot]

Comment (reporter): Maybe this is because my Github account needs to be added? It would be good
to make that clear on the page.

Comment (nwalters512): You didn't provide a GitHub username when requesting your course, so you
weren't automatically added to the repository. Because of that, you're probably seeing a 404,
which is expected for someone without access to a private repository. Suggested copy: "If you
already have repository access, you can change repository permissions on the GitHub access
settings page."
```
