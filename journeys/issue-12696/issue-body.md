### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#12696`](https://github.com/PrairieLearn/PrairieLearn/issues/12696)

**Summary:** The instructor "Issues" views build the reporter `mailto:` link by interpolating the user's email/uid into the URL without encoding, so a uid or email containing a URL-reserved character produces a malformed `mailto:` link.

**Affected area:** instructor → Issues (course and course instance issue lists), and the issue panel shown on a question (`QuestionContainer`).

**Steps to reproduce:**
1. Have a course-caused issue reported by a user whose uid (or email) contains a URL-reserved character — e.g. `hax#er@example.com` (a `#`; `?` and `&` break it too).
2. Open the course-level Issues page as an instructor (`/pl/course/:id/course_admin/issues`).
3. Hover/click the reporter link rendered next to the issue (`<a href="mailto:…">uid</a>`).

**PrairieLearn URL (if applicable):** `/pl/course/:id/course_admin/issues` (also `/pl/course_instance/:id/instructor/course_admin/issues` and the question issue panel)

**Expected:** The link is a valid `mailto:` addressed to the reporter, with the subject and body intact, regardless of the characters in the uid/email.

**Actual:** The recipient and/or subject/body are corrupted. For `hax#er@example.com` the browser parses the recipient as just `hax` and drops the subject and body entirely (everything after `#` becomes a URL fragment). A `?` truncates the address; an `&` injects query parameters.

The reported snippet (from the PR #12689 review):

```ts
const mailtoLink = `mailto:${
    issue.user_email || issue.user_uid || '-'
  }?subject=Reported%20PrairieLearn%20Issue&body=${encodeURIComponent(msgBody)}`;
```

Only `body` is encoded; the recipient is interpolated raw.

**Environment:** reproduced on `master` (commit `e21c3f14`) via the PrairieLearn debug harness · persona: instructor · Chromium.
