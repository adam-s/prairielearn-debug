### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#14640`](https://github.com/PrairieLearn/PrairieLearn/issues/14640)

**Summary:** On the instructor Students (assessment instances) page, the time-limit popover for a student instance renders blank when the minutes field is cleared.

**Affected area:** instructor → assessment instances (Students) → edit the time limit for an open instance (the time-limit popover).

**Steps to reproduce:**
1. As an instructor, open the Students page for an assessment that has an open student instance with a time limit.
2. Open that instance's time-limit popover (e.g. "Add" / "Set remaining time").
3. Click into the minutes field and press Backspace to clear it.
4. The popover content disappears (blank popover).

**PrairieLearn URL (if applicable):** /pl/course_instance/:id/instructor/assessment/:id/instances

**Expected:** the field clears and waits for new input; the popover stays rendered.

**Actual:** the popover renders blank (a client-side render crash).

**Environment:** reproduced on the current default branch; instructor persona; originally reported on macOS Safari 26.3.1.
