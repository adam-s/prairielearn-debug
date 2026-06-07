### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#5283`](https://github.com/PrairieLearn/PrairieLearn/issues/5283)

**Summary:** When course staff are added by UID on the course staff page, a UID that matches no known user (truncated / wrong-format / never-logged-in) is added silently with no message — the person only appears in the roster as a red "Unknown user".

**Affected area:** instructor → course admin → Staff → "Add users"

**Steps to reproduce:**
1. Sign in as an Owner of a course and open the Staff page.
2. Click "Add users" and enter a UID that matches no known user (e.g. a truncated UID without the email domain, like `truncated_staff`).
3. Pick a course role and submit.

**PrairieLearn URL (if applicable):** `/pl/course_instance/:course_instance_id/instructor/course_admin/staff`

**Expected:** A clear, actionable message at submit time telling the instructor the UID matched no known user and to verify the format (typically the full email address).

**Actual:** The "Add users" modal closes with no message. A placeholder user is created and granted the chosen course role, and the only hint is a red "Unknown user" in the roster, explained only by a small tooltip footnote. The instructor has no idea the UID was probably mis-typed.

**Environment:** reproduced on upstream `master` (base commit `e21c3f14`) · persona: administrator/owner · Chromium. The backend procedure `courseStaff.insertByUserUids` already returns an `unknownUsers` list for exactly this case, but the React "Add users" modal ignores it.
