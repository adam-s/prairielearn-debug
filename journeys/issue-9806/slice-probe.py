"""Red-team slice for issue-9806: exercise pl-file-editor's submission render with
crafted inputs and assert the rendered HTML. Runs in the warm container via
slice-run.sh (real prairielearn package + lxml). The element opens its mustache by
relative path, so we chdir into its directory first."""

import base64
import importlib.util
import os

ELEMENT_DIR = "/PrairieLearn/apps/prairielearn/elements/pl-file-editor"
os.chdir(ELEMENT_DIR)

spec = importlib.util.spec_from_file_location(
    "pl_file_editor", os.path.join(ELEMENT_DIR, "pl-file-editor.py")
)
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)


def b64(s: str) -> str:
    return base64.b64encode(s.encode("utf-8")).decode("utf-8")


def make_data(panel, files, *, ai_grading=False):
    return {
        "panel": panel,
        "submitted_answers": {"_files": files},
        "options": {"submission_files_url": "/sub/files"},
        "ai_grading": ai_grading,
        "editable": False,
        "format_errors": {},
    }


def case(name, ok):
    print(f"[{'PASS' if ok else 'FAIL'}] {name}")
    if not ok:
        raise SystemExit(f"red-team case failed: {name}")


# 1. Normal submission: file content + name shown, content HTML-escaped.
html = mod.render(
    '<pl-file-editor file-name="answer.py"></pl-file-editor>',
    make_data("submission", [{"name": "answer.py", "contents": b64("def f(n):\n    return n")}]),
)
case("normal: filename shown", "answer.py" in html)
case("normal: content shown", "def f(n):" in html)
case("normal: not blank", html.strip() != "")

# 2. XSS in content must be escaped (mustache {{ }} escapes).
xss = '<script>alert(1)</script>'
html = mod.render(
    '<pl-file-editor file-name="x.py"></pl-file-editor>',
    make_data("submission", [{"name": "x.py", "contents": b64(xss)}]),
)
case("xss: raw <script> NOT present", "<script>alert(1)</script>" not in html)
case("xss: escaped form present", "&lt;script&gt;" in html)

# 3. Empty submission (allow-blank): filename shown, no crash, no "No file" message.
html = mod.render(
    '<pl-file-editor file-name="blank.py" allow-blank="true"></pl-file-editor>',
    make_data("submission", [{"name": "blank.py", "contents": b64("")}]),
)
case("empty: filename shown", "blank.py" in html)
case("empty: treated as has_file (empty pre)", "No file was submitted" not in html)

# 4. No file submitted for this element's name → "No file was submitted".
html = mod.render(
    '<pl-file-editor file-name="missing.py"></pl-file-editor>',
    make_data("submission", [{"name": "other.py", "contents": b64("x")}]),
)
case("missing: shows 'No file was submitted'", "No file was submitted" in html)
case("missing: does NOT show other element's file content", "other.py" not in html)

# 5. Multiple editors: each renders only its own file.
files = [
    {"name": "a.py", "contents": b64("AAA")},
    {"name": "b.py", "contents": b64("BBB")},
]
html_a = mod.render('<pl-file-editor file-name="a.py"></pl-file-editor>', make_data("submission", files))
html_b = mod.render('<pl-file-editor file-name="b.py"></pl-file-editor>', make_data("submission", files))
case("multi: a shows only AAA", "AAA" in html_a and "BBB" not in html_a)
case("multi: b shows only BBB", "BBB" in html_b and "AAA" not in html_b)

# 6. Opt-out: show-file-in-submission="false" renders nothing.
html = mod.render(
    '<pl-file-editor file-name="answer.py" show-file-in-submission="false"></pl-file-editor>',
    make_data("submission", [{"name": "answer.py", "contents": b64("hidden")}]),
)
case("opt-out: renders empty string", html.strip() == "")

# 7. AI grading: renders nothing (matches pl-file-preview).
html = mod.render(
    '<pl-file-editor file-name="answer.py"></pl-file-editor>',
    make_data("submission", [{"name": "answer.py", "contents": b64("x")}], ai_grading=True),
)
case("ai-grading: renders empty string", html.strip() == "")

# 8. Large file: renders without breaking (10000 lines).
big = "\n".join(f"line {i}" for i in range(10000))
html = mod.render(
    '<pl-file-editor file-name="big.py"></pl-file-editor>',
    make_data("submission", [{"name": "big.py", "contents": b64(big)}]),
)
case("large: renders, contains last line", "line 9999" in html)

# 9. Answer panel: still renders nothing (unchanged behavior).
html = mod.render(
    '<pl-file-editor file-name="answer.py"></pl-file-editor>',
    make_data("answer", [{"name": "answer.py", "contents": b64("x")}]),
)
case("answer-panel: renders empty string", html.strip() == "")

# 10. Non-UTF8 / undecodable contents: falls back to "No file" (no crash).
html = mod.render(
    '<pl-file-editor file-name="bin.dat"></pl-file-editor>',
    make_data("submission", [{"name": "bin.dat", "contents": base64.b64encode(b"\xff\xfe\x00").decode()}]),
)
case("non-utf8: no crash, shows 'No file was submitted'", "No file was submitted" in html)

# 11. Question panel still renders the editor (regression guard).
html = mod.render(
    '<pl-file-editor file-name="answer.py">def f(): pass</pl-file-editor>',
    make_data("question", []),
)
case("question-panel: still renders editor", "file-editor-" in html)

print("\nALL RED-TEAM CASES PASSED")
