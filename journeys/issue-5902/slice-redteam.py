"""Red-team slice for issue-5902 fix: pl-file-editor / pl-rich-text-editor.

Runs INSIDE the warm container (PL python env). For each element we drive
parse() then render(panel="question") with crafted submissions and check whether
the "Invalid" badge appears beside the input. Expectations:

  invalid (empty, no allow-blank)  -> badge PRESENT  (the fix)
  valid (content submitted)        -> badge ABSENT   (no false positive)
  allow-blank + empty              -> badge ABSENT   (blank is valid)

The probe chdir's into each element dir so its relative mustache opens.
"""

import base64
import copy
import importlib.util
import os
import sys

ELEMENTS = "/PrairieLearn/apps/prairielearn/elements"


def load(modpath, name):
    spec = importlib.util.spec_from_file_location(name, modpath)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def base_data():
    return {
        "params": {},
        "preferences": {},
        "correct_answers": {},
        "submitted_answers": {},
        "format_errors": {},
        "partial_scores": {},
        "score": 0,
        "feedback": {},
        "variant_seed": "1",
        "options": {},
        "raw_submitted_answers": {},
        "editable": True,
        "panel": "question",
        "correct_answer_shown": False,
        "extensions": {},
        "num_valid_submissions": 0,
        "manual_grading": False,
        "ai_grading": False,
        "gradable": True,
        "answers_names": {},
    }


def has_invalid_badge(html: str) -> bool:
    # The badge text is "Invalid" inside a text-bg-danger badge with a More info popover.
    return ("badge text-bg-danger" in html and "Invalid" in html and "Format error" in html)


def run_case(eldir, modname, element_html, raw_answer, allow_blank_attr):
    os.chdir(os.path.join(ELEMENTS, eldir))
    mod = load(os.path.join(ELEMENTS, eldir, f"{eldir}.py"), modname.replace("-", "_"))
    answer_name_fn = mod.get_answer_name
    data = base_data()
    # answer name depends on file-name attr; derive via the element's own helper.
    # For file-editor: get_answer_name(file_name); rich-text: get_answer_name(file_name).
    file_name = "answer.py" if eldir == "pl-file-editor" else "answer.html"
    aname = answer_name_fn(file_name)
    if raw_answer is not None:
        data["submitted_answers"][aname] = raw_answer
        data["raw_submitted_answers"][aname] = raw_answer
    mod.parse(element_html, data)
    html = mod.render(element_html, data)
    return has_invalid_badge(html), data["format_errors"]


def main():
    results = {}

    # --- pl-file-editor ---
    fe_html = '<pl-file-editor file-name="answer.py"></pl-file-editor>'
    fe_html_blank = '<pl-file-editor file-name="answer.py" allow-blank="true"></pl-file-editor>'
    valid_b64 = base64.b64encode(b"print('hi')").decode()

    results["fe_invalid_empty"] = run_case("pl-file-editor", "pl-file-editor", fe_html, "", False)
    results["fe_valid"] = run_case("pl-file-editor", "pl-file-editor", fe_html, valid_b64, False)
    results["fe_blank_empty"] = run_case("pl-file-editor", "pl-file-editor", fe_html_blank, "", True)

    # --- pl-rich-text-editor ---
    rte_html = '<pl-rich-text-editor file-name="answer.html"></pl-rich-text-editor>'
    rte_html_blank = '<pl-rich-text-editor file-name="answer.html" allow-blank="true"></pl-rich-text-editor>'
    rte_valid = base64.b64encode(b"<p>hello world</p>").decode()

    results["rte_invalid_empty"] = run_case("pl-rich-text-editor", "pl-rich-text-editor", rte_html, "", False)
    results["rte_valid"] = run_case("pl-rich-text-editor", "pl-rich-text-editor", rte_html, rte_valid, False)
    results["rte_blank_empty"] = run_case("pl-rich-text-editor", "pl-rich-text-editor", rte_html_blank, "", True)

    expect = {
        "fe_invalid_empty": True,
        "fe_valid": False,
        "fe_blank_empty": False,
        "rte_invalid_empty": True,
        "rte_valid": False,
        "rte_blank_empty": False,
    }

    ok = True
    for k, (badge, errs) in results.items():
        want = expect[k]
        status = "OK" if badge == want else "FAIL"
        if badge != want:
            ok = False
        print(f"{status:4} {k:20} badge={badge!s:5} want={want!s:5} format_errors_keys={list(errs.keys())}")
    print("ALL_PASS=" + str(ok))
    sys.exit(0 if ok else 1)


main()
