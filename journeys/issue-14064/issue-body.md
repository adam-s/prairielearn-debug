## Make the instructor message for Python-exception issues user-friendly

> Tracks upstream issue: https://github.com/PrairieLearn/PrairieLearn/issues/14064

When a question's Python code (`server.py`, a course element, or a core element) raises an exception, PrairieLearn records a course **issue**. The worker process prints the traceback to stderr and exits, so the Node side only sees a generic process-exit error — and that meaningless string becomes the **Instructor message**:

- Element / `question.html` errors → `CourseIssueError: CodeCallerNative child process exited unexpectedly, code = 1, signal = null`
- `server.py` errors → `…/server.py: Error calling generate(): Error: CodeCallerNative child process exited unexpectedly, code = 1, signal = null`

This tells instructors nothing of essence and, for non-technical users, is confusing and scary. The actual cause (e.g. `RuntimeError: deliberately broken generate function`, `KeyError: 'answers-name'`, `Exception: Required attribute 'xyz' missing`) is only visible if they expand the **Console log** panel and read to the bottom of the traceback.

### Expected

The instructor message should surface the **Python exception text itself** — e.g. show `Exception: Required attribute 'xyz' missing` directly in the message — while keeping the full traceback in the existing Console log panel.

### Notes

The friendly text is already captured: the code caller attaches the worker's stderr/stdout as `err.data.outputBoth`, and `freeform.ts` already passes it through to the issue (`system_data.courseErrData.outputBoth`, rendered in the Console log panel). The fix is to extract the exception summary line from that captured output and use it as the instructor message, at the single point where the `CourseIssueError` is composed.

This is the follow-up the maintainers deferred from #14062 (which improved the *traceback formatting* but explicitly left the instructor message for later).
