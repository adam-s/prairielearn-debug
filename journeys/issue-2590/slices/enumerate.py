"""
Slice: enumerate pl-checkbox help-text generation vs. what parse() actually enforces.

These three functions are copied VERBATIM from apps/prairielearn/elements/pl-checkbox/pl-checkbox.py
(generate_insert_text, plus the helptext-branch decision in render(), plus the
validity interval parse() enforces). Pure ints/bools/strings -> no lxml needed.

The goal: find configs where the rendered help text MISDESCRIBES the actual
[min_options_to_select, max_options_to_select] interval enforced by parse().
"""

MIN_SELECT_DEFAULT = 1


# ---- VERBATIM from pl-checkbox.py ----
def generate_number_correct_text(*, num_correct, show_number_correct):
    if show_number_correct:
        if num_correct == 1:
            return " There is exactly <b>1</b> correct option in the list above."
        else:
            return f" There are exactly <b>{num_correct}</b> correct options in the list above."
    else:
        return ""


def generate_insert_text(
    *,
    num_correct,
    num_display_answers,
    show_number_correct,
    detailed_help_text,
    has_min_select_attrib,
    has_max_select_attrib,
    min_options_to_select,
    max_options_to_select,
):
    number_correct_text = generate_number_correct_text(
        num_correct=num_correct, show_number_correct=show_number_correct
    )
    show_min_select = (
        has_min_select_attrib and min_options_to_select != MIN_SELECT_DEFAULT
    )
    show_max_select = (
        has_max_select_attrib and max_options_to_select != num_display_answers
    )
    if detailed_help_text or (show_min_select and show_max_select):
        if min_options_to_select != max_options_to_select:
            insert_text = f" between <b>{min_options_to_select}</b> and <b>{max_options_to_select}</b> options."
        else:
            insert_text = f" exactly <b>{min_options_to_select}</b> options."
    elif show_min_select:
        insert_text = f" at least <b>{min_options_to_select}</b> options."
    elif show_max_select:
        insert_text = f" at most <b>{max_options_to_select}</b> options."
    else:
        insert_text = " at least 1 option."
    insert_text += number_correct_text
    return insert_text


def render_helptext(
    *,
    num_correct,
    num_display_answers,
    detailed_help_text,
    has_min_select_attrib,
    has_max_select_attrib,
    min_options_to_select,
    max_options_to_select,
    show_number_correct=False,
):
    """The visible help text, as render() composes it (lines 561-589)."""
    insert_text = generate_insert_text(
        num_correct=num_correct,
        num_display_answers=num_display_answers,
        show_number_correct=show_number_correct,
        detailed_help_text=detailed_help_text,
        has_min_select_attrib=has_min_select_attrib,
        has_max_select_attrib=has_max_select_attrib,
        min_options_to_select=min_options_to_select,
        max_options_to_select=max_options_to_select,
    )
    number_correct_text = generate_number_correct_text(
        num_correct=num_correct, show_number_correct=show_number_correct
    )
    show_min_select = (
        has_min_select_attrib and min_options_to_select != MIN_SELECT_DEFAULT
    )
    show_max_select = (
        has_max_select_attrib and max_options_to_select != num_display_answers
    )
    if detailed_help_text or show_min_select or show_max_select:
        return f"Select {insert_text}"
    else:
        return f"Select all possible options that apply.{number_correct_text}"


def enforced_interval(min_opt, max_opt):
    """parse() requires: min_options_to_select <= len(submitted) <= max_options_to_select."""
    return (min_opt, max_opt)


def describe_interval(lo, hi):
    if lo == hi:
        return f"exactly {lo}"
    return f"between {lo} and {hi} (inclusive)"


# strip HTML for readability
import re
def plain(s):
    return re.sub(r"</?b>", "", s)


# ---- enumerate configurations ----
# Each row: (label, kwargs to render_helptext). min/max_options_to_select are the
# EFFECTIVE values get_min/get_max return (= what parse enforces).
cases = [
    # label, num_correct, num_display, detailed, has_min, has_max, min_opt, max_opt
    ("no limits (3 correct of 5)",          3, 5, False, False, False, 1, 5),
    ("min-select=2 only",                   3, 5, False, True,  False, 2, 5),
    ("max-select=3 only",                   2, 5, False, False, True,  1, 3),
    ("min-select=2 max-select=4",           3, 5, False, True,  True,  2, 4),
    ("min-select=3 max-select=3 (==)",      3, 5, False, True,  True,  3, 3),
    ("detailed, min-correct=2 max-correct=4",3,5, True,  False, False, 2, 4),
    ("detailed, min==max (2,2)",            2, 5, True,  False, False, 2, 2),
    # The interesting/edge ones:
    ("max-select=4 (==num_display=4!)",     2, 4, False, False, True,  1, 4),
    ("min-select=1 (==default)",            3, 5, False, True,  False, 1, 5),
    ("min-select=1 max-select=3",           2, 5, False, True,  True,  1, 3),
    ("max-select=5 == num_display=5",       2, 5, False, False, True,  1, 5),
    ("min-select=2 max-select=5(==display)",3, 5, False, True,  True,  2, 5),
]

print("=" * 100)
print(f"{'CONFIG':<42}{'ENFORCED':<22}{'HELP TEXT SAYS'}")
print("=" * 100)
flagged = []
for (label, nc, nd, det, hmin, hmax, lo, hi) in cases:
    txt = plain(render_helptext(
        num_correct=nc, num_display_answers=nd, detailed_help_text=det,
        has_min_select_attrib=hmin, has_max_select_attrib=hmax,
        min_options_to_select=lo, max_options_to_select=hi,
    ))
    enforced = describe_interval(lo, hi)
    # Heuristic accuracy check: does the help text mention the enforced bounds?
    # "all possible options that apply" with lo>1 or hi<nd is the classic inaccuracy.
    is_allapply = "all possible options that apply" in txt
    misleads = False
    reason = ""
    if is_allapply:
        # "select all that apply" implies any subset including possibly forced-all.
        # It's the default-ish text. Inaccurate when a real constraint exists that
        # this text hides — but with lo==1,hi==nd it's the honest "no constraint" case.
        if lo != 1 or hi != nd:
            misleads = True
            reason = f"hides constraint (enforced {enforced} of {nd})"
    else:
        # constrained text. Check it states BOTH active bounds.
        states_min = (f"at least {lo}" in txt) or (f"between {lo}" in txt) or (f"exactly {lo}" in txt)
        states_max = (f"at most {hi}" in txt) or (f"and {hi} options" in txt) or (f"exactly {hi}" in txt)
        active_min = lo != 1
        active_max = hi != nd
        if active_min and not states_min:
            misleads = True; reason = f"omits active min={lo}"
        if active_max and not states_max:
            misleads = True; reason = (reason + "; " if reason else "") + f"omits active max={hi}"
    flag = "  <-- INACCURATE" if misleads else ""
    if misleads:
        flagged.append((label, enforced, txt, reason))
    print(f"{label:<42}{enforced:<22}{txt!r}{flag}")
    if misleads:
        print(f"{'':<64}reason: {reason}")

print("=" * 100)
print(f"\nFLAGGED {len(flagged)} inaccurate config(s):")
for (label, enforced, txt, reason) in flagged:
    print(f"  - {label}: enforced {enforced}; text {txt!r} ({reason})")
