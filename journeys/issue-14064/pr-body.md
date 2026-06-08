## Make instructor messages for Python-exception issues user-friendly

Fixes the fork-internal issue tracking upstream https://github.com/PrairieLearn/PrairieLearn/issues/14064.

When question code (`server.py`, a course element, or a core element) raises, the worker prints its traceback and exits, so Node only sees a generic process-exit error. Today that becomes the **Instructor message** on the course issue — `CodeCallerNative child process exited unexpectedly, code = 1, signal = null` — which tells instructors nothing. This surfaces the **actual Python exception** (which is already captured) as the instructor message, while leaving the full traceback in the Console log panel.

### Before / after (instructor issue view)

Captured live by previewing the `brokenGeneration` question (its `generate()` raises `RuntimeError("deliberately broken generate function")`) as an instructor. The **Instructor message** row is the only thing that changes — the **Console log** panel (full traceback) is identical in both, so no information is lost.

**Before** — the headline is the meaningless process-exit string:

> Instructor message: `CourseIssueError: …/brokenGeneration/server.py: Error calling generate(): Error: CodeCallerNative child process exited unexpectedly, code = 1, signal = null`

![before — generic process-exit message](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-14064/evidence-assets/14064-before-instructor-message.jpg)

**After** — the headline is the real exception:

> Instructor message: `CourseIssueError: …/brokenGeneration/server.py: Error calling generate(): RuntimeError: deliberately broken generate function`

![after — real Python exception](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-14064/evidence-assets/14064-after-instructor-message.jpg)

### The change

The friendly text is already attached to the caught error as `err.data.outputBoth` (the worker's captured stderr/stdout — the same data already rendered in the issue's Console log panel and already mined by `aiQuestionGeneration.ts`). We extract the exception summary line from it at the single composition point.

New pure helper `apps/prairielearn/src/question-servers/python-error.ts` (mirrors the existing `question-servers/user-context.ts`):

```ts
export function extractPythonExceptionSummary(outputBoth: string): string | null {
  const lines = stripAnsi(outputBoth).split('\n').map((line) => line.trimEnd());
  // ... skip trailing blanks; peel off trailing `[NOTE] …` lines (element-source notes); ...
  // the exception summary is the last remaining non-blank, non-scaffolding line.
}

export function getInstructorErrorMessage(
  err: { message: string; data?: { outputBoth?: string } | null },
  fallback: string = err.message,
): string {
  const summary = err.data?.outputBoth != null
    ? extractPythonExceptionSummary(err.data.outputBoth) : null;
  return summary ?? fallback;
}
```

Wired into `freeform.ts` at the two sites that wrap a thrown Python execution error:

```diff
- new CourseIssueError(err.message, { data: err.data, cause: err, fatal: true })          // element/question.html
+ new CourseIssueError(getInstructorErrorMessage(err), { data: err.data, cause: err, fatal: true })

- `${serverFile}: Error calling ${phase}(): ${err.toString()}`                            // server.py
+ `${serverFile}: Error calling ${phase}(): ${getInstructorErrorMessage(err, err.toString())}`
```

### Why it's correct

- Python always terminates a traceback with the exception summary (`ExceptionType: message`), optionally followed by `[NOTE] …` lines from `BaseException.add_note(...)` (the worker uses these to record which element was being processed — added in #14062). The helper returns that summary line and appends any notes as context; `stripAnsi` removes the Rich color codes (the same codes `ansiToHtml` renders in the Console log).
- It is **purely the headline string** that changes. `err.data`/`systemData`, `courseData`, `studentMessage`, the `fatal` flag, and the full traceback panel are all untouched — no information is lost.
- The `server.py` site keeps its useful `server.py: Error calling generate():` prefix and only replaces the meaningless suffix; its per-site `fallback = err.toString()` preserves byte-for-byte behavior when no traceback is present.

### Regression check / blast radius

- Only the two `freeform.ts` constructions that carry `data: err.data` change. The other `CourseIssueError`s in freeform (validation, mustache template, "output logged on console", dynamic-dependency conflicts) have **no `outputBoth`**, so `getInstructorErrorMessage` returns the fallback and they are unchanged.
- `issues.ts` (the shared issue-insert path) is untouched, so manually-reported issues and any non-Python-crash issues keep their current messages. Both native and container code-callers populate `outputBoth`, so the improvement applies in both modes (and to the container's differently-worded exit message).
- `getInstructorErrorMessage` is new and called only from the two freeform sites; `extractPythonExceptionSummary` only from the helper + its test.
- Repo-wide search found **no** test or e2e spec that asserts on `instructor_message` content or on the old `"child process exited"` string outside the code-caller source — nothing downstream pattern-matches the old text. The `exam.test.ts` `brokenGeneration` block asserts only the *student-facing* "Broken question" text, which is unchanged.
- No SQL/query changes.

### Tests

- New unit test `apps/prairielearn/src/question-servers/python-error.test.ts` (mirrors `user-context.test.ts`): feeds realistic captured tracebacks (server.py `RuntimeError`, element `KeyError` + `[NOTE]`, ANSI-colored `Exception`) and asserts the friendly summary is produced (and the generic process-exit string is gone), notes are appended, ANSI is stripped, and it falls back when there's no traceback. **RED on base** (the helper module doesn't exist, so the `freeform.ts` import fails to resolve) → **GREEN with the fix** (8/8).
- Existing neighbors all green with the fix: `user-context.test.ts` (9), `issues.test.ts` (6), `exam.test.ts` (2609 — incl. the `brokenGeneration` student-facing "Broken question" block, unchanged), `courseElementExtension.test.ts` (7), `exampleCourseQuestionsComplete.test.ts` (176 — renders every example-course question through the changed `freeform.ts` path).
- **End-to-end verified on a live stack.** Previewing the real broken question produced the captured `outputBoth` from the live Rich excepthook, whose stripped tail is exactly `RuntimeError: deliberately broken generate function` — confirming the "last non-`[NOTE]`, non-scaffolding line" heuristic picks the intended summary (Rich appends no trailing decoration after the summary). The before/after screenshots above are from that same run.
- No SQL/query/schema change → no query-performance audit needed.
