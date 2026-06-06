# issue-12397: Time limit edit button visible even when lacking permissions

Source: https://github.com/PrairieLearn/PrairieLearn/issues/12397

## Problem
On an assessment's "Students" tab, the per-row **time limit edit** button (and its
"Set" popover) is shown to staff who lack Student Data Editor permission. Clicking
"Set" silently fails with a 403.

## Reproduce
1. View an assessment's Students tab as a staff member with **Student Data Viewer** (not Editor).
2. The per-row time-limit edit button is present and its popover opens.
3. Clicking "Set" → request fails 403 with no visible feedback.

## Expected vs Actual
- Expected: either the button is gated, or (maintainer-preferred) it shows a permission warning on click — like the "Actions" button does.
- Actual: button + popover shown; "Set" silently 403s.

## Root-cause hypothesis (frontend / client asset)
The popover is attached to every `.time-limit-edit-button` regardless of permission.
- Ring-0 suspect: `apps/prairielearn/assets/scripts/instructorAssessmentInstancesClient.tsx`
  — reads `hasCourseInstancePermissionEdit` (line ~21) but attaches the popover to all
  `.time-limit-edit-button` (line ~58) without gating; the per-row button is rendered in
  the bootstrap-table row formatter here.
- Reference pattern to mirror: the **"Action for all"** dropdown in
  `instructorAssessmentInstances.html.tsx:85` is server-gated and shows a disabled
  **"Must have editor permission"** item when `!has_course_instance_permission_edit`.

## Fix options
1. Gate the per-row button on `hasCourseInstancePermissionEdit` (simplest).
2. **Maintainer-preferred:** show the button but display a permission warning on click
   (mirror the "Actions" button). More faithful to the request.

## Test + evidence plan (VISUAL + permission → screenshots REQUIRED)
- Layer: **Playwright e2e** (the button is client-rendered; cheerio/route tests can't see it).
- Persona: a **Viewer-not-Editor** — via effective-user emulation (downgrade course-instance role) or a seeded Viewer staff user.
- Assert: with the fix, an unauthorized user cannot reach a silently-failing "Set" (button gated / warns); an Editor is unchanged.
- **before/after screenshots** of the Students tab as the Viewer (button present→403 vs gated/warning), hosted via `scripts/upload-evidence.sh`.

## ⚠ HARNESS NOTE (address in GATHER)
`apps/prairielearn/assets/scripts/` is **not** bind-mounted by docker-compose (only
`apps/prairielearn/src`, `python`, `elements` are). Client assets are baked into the
image (`public/build/`), so editing this `.tsx` in the worktree will **not** hot-reload.
GATHER must rebuild the client assets after editing (extend the package-rebuild
mechanism in `pl-entrypoint.sh`, or mount `assets/` + rebuild) — otherwise the fix
won't take effect in the running stack. This is the harness gap this journey surfaces.

## Issue body
```
The time limit edit button is visible on an assessment's "Students" tab even when the user doesn't have Student Data Editor permissions. We show the popover, allow "Set", and then it silently fails (403). We should probably do something similar to the "Actions" button, where we show the button but show a permissions warning when clicked.
```
