### Appears resolved on master

**Upstream issue:** [`PrairieLearn/PrairieLearn#12462`](https://github.com/PrairieLearn/PrairieLearn/issues/12462) — *"Improve messaging for Github link on staff page"* (OPEN)

**Summary:** The reported defect — the course **staff page** showing an inline "GitHub access settings page" link to `…/settings/access` (which **404s** for staff without repo access) under misleading copy that implied anyone could change permissions — **no longer reproduces on current `master`**. The broken link and copy were removed and replaced by a single, non-broken docs link, and the improved messaging the reporter and maintainer asked for now lives in the docs. This is a close-suggestion with empirical before/after proof.

**Affected area:** instructor → course staff page (`/pl/course_instance/:id/instructor/course_admin/staff`), the GitHub-access message in the staff-access dialogs.

### Before → after (empirical)

**Before** — the original buggy state (reproduced in the harness by re-injecting the pre-refactor markup): the staff-access dialog shows *"The settings above do not affect access to the course's Git repository. To change repository permissions, go to the **GitHub access settings page**"* — a hard `…/settings/access` link that 404s for users without repo access.

![before: broken GitHub access settings link + misleading copy](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-12462/evidence-assets/before-broken-github-link.jpg)

**After** — current `master`: the same dialog now shows a single, non-broken link *"Learn more about GitHub access and course content / student data access levels"* → the docs.

![after: single non-broken docs link on current master](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-12462/evidence-assets/after-docs-link.jpg)

### What was reported (2025-07)
> Upon setting up my new course, I noticed that the link from the settings page to Github settings is broken (`https://github.com/.../settings/access`).

Maintainer ([comment](https://github.com/PrairieLearn/PrairieLearn/issues/12462)): the 404 is expected for someone without access to a private repo, and suggested clearer copy such as *"If you already have repository access, you can change repository permissions on the GitHub access settings page."*

### Steps to reproduce (the reported flow)
1. Open the course staff page (`/pl/course_instance/:id/instructor/course_admin/staff`).
2. Open a staff-access dialog (per-row "Change access", bulk edit, or "Add users").
3. Observe the GitHub-access message / link at the foot of the dialog.

### Expected vs actual (current master, `e21c3f14`)
- **Expected:** messaging that makes clear you need *existing* repo access, and what to do otherwise.
- **Actual (now):** ✅ resolved. The broken per-repo `…/settings/access` link and the "go to the GitHub access settings page" copy are **gone**. The dialog links to [`docs.prairielearn.com/course/#course-staff`](https://docs.prairielearn.com/course/#course-staff), whose "Course staff" section now reads:
  > Course content and student data access roles do not affect access to the course's Git repository. To change repository permissions, visit the GitHub access settings page for the course. **If you require access to the Git repository, contact the owner of that repository. If you are an owner and do not have GitHub access, contact us on Slack in `#pl-help`.**

  This matches the maintainer's suggested copy and adds the missing "what to do if you don't have access" guidance.

### Proof (empirical — harness, render-gated)
Browser scenario drives the staff page as an owner, opens the "Add users" dialog, and asserts: (A) no `/settings/access` URL and no inline "GitHub access settings page" anchor anywhere on the page, and (B) the replacement docs link is present and targets `…/course/#course-staff`.

**Red↔green** (proves the resolution *and* that the bug was once real):
- **GREEN** on current `master`: scenario passes (1 passed).
- **RED** via an in-place toggle: re-inject the original buggy markup into the staff page's message —
  ```tsx
  // re-create the pre-refactor state
  To change repository permissions, go to the{' '}
  <a href={`${repoPrefix}/settings/access`} target="_blank" rel="noreferrer">
    GitHub access settings page
  </a>.
  ```
  → the scenario **fails**, catching both the broken `…/settings/access` URL and the misleading anchor (see the "before" screenshot above). Restoring it returns to green.

**Note on idiom:** the staff page is a hydrated React component and the GitHub-access message renders **client-side** inside a modal — the server HTML response contains none of it (verified: 24 KB response, zero occurrences). So a server-side `fetchCheerio` route test can't cover it; the Playwright scenario is the appropriate regression check for this client-rendered modal content.

**Red-team (siblings):**
- Repo configured vs not — the replacement link is a single static docs URL, identical regardless of `course.repository`, so it cannot 404 the way the old per-repo `…/settings/access` link did.
- Other GitHub links in the app — none build `…/settings/access`; all repo links go through `courseRepoContentUrl` → `…/tree/<branch>` (a valid "View on GitHub" source link) and render nothing when there is no repo. Unaffected.
- `apps/prairielearn/src/lib/github.test.ts` — 19/19 pass (covers `httpPrefixForCourseRepo`, the helper that built the old URL).

### The resolving change
`git log -S "settings/access"` →
- **Added** by `21d77c101` "Add link to GitHub access settings from course staff page (#10316)" (2024-08).
- **Removed** by **`1e00357d3` "Revamp and Tanstack-ify Staff Page table and access editing (#14565)" (2026-04-21)** — commit message: *"remove access levels suggestions in favor of link to docs"*. This is in current `master`.

**Environment:** reproduced on upstream `master` @ `e21c3f14383b2a05ac3f01abb1a45c478cee96c6`; instructor/owner persona; PrairieLearn dev stack; render-gated Playwright.

### Suggestion
#12462 can be **closed as resolved** by #14565. If maintainers want a guard against regression, the resolved behavior could be pinned with a small Playwright check that opens a staff-access dialog and asserts the message links to the docs (not a per-repo `…/settings/access` URL).
