### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#10523`](https://github.com/PrairieLearn/PrairieLearn/issues/10523)

**Summary:** On the instructor assessment instance page, the *Change total points* and *Change total percentage score* edit popovers render their trailing addon (`/<max_points>` and `%`) unstyled and detached from the input — a Bootstrap 4 → Bootstrap 5 migration leftover.

**Affected area:** instructor → assessment instance → *Change total points* / *Change total percentage score* edit popovers.

**Steps to reproduce:**
1. As an instructor (course-instance editor), open a student's assessment instance: `/pl/course_instance/:id/instructor/assessment_instance/:assessment_instance_id`.
2. Click the pencil (edit) button next to **Points** (or next to **Score**).
3. Look at the trailing `/<max>` (or `%`) beside the input in the popover.

**PrairieLearn URL (if applicable):** `/pl/course_instance/:id/instructor/assessment_instance/:assessment_instance_id`

**Expected:** the trailing `/<max>` and `%` render as a Bootstrap input-group addon — attached to the input with the standard grey background, border, and padding (matching the per-question edit popover).

**Actual:** the trailing text renders as a plain inline span with no input-group styling: transparent background, no border, no padding, and it wraps/floats away from the input.

**Root cause:** both popover forms use the Bootstrap 4 class `input-group-addon`, which was removed in Bootstrap 5 (renamed `input-group-text`). PL is on `bootstrap@^5.3.8`, and `input-group-addon` appears in only this one file, with no CSS shim — so the span is unstyled.

**Environment:** reproduced on `master` (commit `e21c3f14`) in the PrairieLearn debug harness · persona: instructor · Chromium.
