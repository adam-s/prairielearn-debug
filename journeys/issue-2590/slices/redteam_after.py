"""
Red-team the FIX exhaustively. Reproduces render()'s helptext branch with the new
default-case string, then re-checks every (min,max,num_display) the element can
produce: does the visible text now agree with what parse() enforces, AND did any
constrained branch change (it must not)?
"""
import re

MIN_SELECT_DEFAULT = 1


def generate_number_correct_text(*, num_correct, show_number_correct):
    if show_number_correct:
        if num_correct == 1:
            return " There is exactly <b>1</b> correct option in the list above."
        return f" There are exactly <b>{num_correct}</b> correct options in the list above."
    return ""


def generate_insert_text(*, num_correct, num_display_answers, show_number_correct,
                         detailed_help_text, has_min_select_attrib, has_max_select_attrib,
                         min_options_to_select, max_options_to_select):
    number_correct_text = generate_number_correct_text(num_correct=num_correct, show_number_correct=show_number_correct)
    show_min_select = has_min_select_attrib and min_options_to_select != MIN_SELECT_DEFAULT
    show_max_select = has_max_select_attrib and max_options_to_select != num_display_answers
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


def render_helptext_FIXED(*, num_correct, num_display_answers, detailed_help_text,
                          has_min_select_attrib, has_max_select_attrib,
                          min_options_to_select, max_options_to_select, show_number_correct=False):
    insert_text = generate_insert_text(
        num_correct=num_correct, num_display_answers=num_display_answers,
        show_number_correct=show_number_correct, detailed_help_text=detailed_help_text,
        has_min_select_attrib=has_min_select_attrib, has_max_select_attrib=has_max_select_attrib,
        min_options_to_select=min_options_to_select, max_options_to_select=max_options_to_select)
    number_correct_text = generate_number_correct_text(num_correct=num_correct, show_number_correct=show_number_correct)
    show_min_select = has_min_select_attrib and min_options_to_select != MIN_SELECT_DEFAULT
    show_max_select = has_max_select_attrib and max_options_to_select != num_display_answers
    if detailed_help_text or show_min_select or show_max_select:
        return f"Select {insert_text}"
    # ---- FIXED default branch ----
    return f"Select all options that apply. You must select at least one option.{number_correct_text}"


def plain(s):
    return re.sub(r"</?b>", "", s)


def claimed_interval(text, num_display):
    t = plain(text)
    m = re.search(r"between (\d+) and (\d+) options", t)
    if m:
        return int(m.group(1)), int(m.group(2))
    m = re.search(r"exactly (\d+) options", t)
    if m:
        return int(m.group(1)), int(m.group(1))
    m = re.search(r"at least (\d+) options?", t)
    if m:
        return int(m.group(1)), num_display
    m = re.search(r"at most (\d+) options", t)
    if m:
        return 1, int(m.group(1))
    # FIXED default text now states "at least one option" explicitly.
    if "all options that apply" in t and "at least one option" in t:
        return 1, num_display
    if "all possible options that apply" in t:  # would be the OLD (bad) text
        return 0, num_display
    return None


bad_rows = []
default_rows = []
for nd in range(2, 7):
    for lo in range(1, nd + 1):
        for hi in range(lo, nd + 1):
            for (hmin, hmax, det, snc, prov) in [
                (lo > 1, hi < nd, False, False, "explicit min/max-select"),
                (False, False, True, False, "detailed (min/max-correct)"),
                (lo > 1, hi < nd, False, True, "explicit + show-number-correct"),
            ]:
                txt = plain(render_helptext_FIXED(
                    num_correct=min(hi, nd), num_display_answers=nd, detailed_help_text=det,
                    has_min_select_attrib=hmin, has_max_select_attrib=hmax,
                    min_options_to_select=lo, max_options_to_select=hi, show_number_correct=snc))
                ci = claimed_interval(txt, nd)
                enforced = (lo, hi)
                # record what the DEFAULT (no constraint shown) branch produces
                is_default = "all options that apply" in txt
                if is_default:
                    default_rows.append((nd, enforced, txt))
                bad = []
                if ci is None:
                    bad.append("unparseable")
                else:
                    clo, chi = ci
                    if clo < lo: bad.append(f"under-min (text>={clo} parse>={lo})")
                    if chi > hi: bad.append(f"under-max (text<={chi} parse<={hi})")
                    if clo > lo: bad.append(f"over-min (text>={clo} parse>={lo})")
                    if chi < hi: bad.append(f"over-max (text<={chi} parse<={hi})")
                if bad:
                    bad_rows.append((nd, enforced, prov, txt, "; ".join(bad)))

print("RED-TEAM after fix")
print(f"flagged inaccurate config-instances: {len(bad_rows)}")
for r in bad_rows[:30]:
    print("  ", r)
print()
print("DEFAULT-branch text now reads (sample):")
seen = set()
for (nd, enf, txt) in default_rows:
    if txt in seen: continue
    seen.add(txt)
    print(f"  {txt!r}")
print()
# Sibling check: confirm constrained branches are BYTE-IDENTICAL to pre-fix.
# (We only changed the else branch; assert no constrained text contains the new sentence.)
leak = [t for (_, _, t) in default_rows if False]
constrained_leak = []
for nd in range(2, 7):
    for lo in range(1, nd + 1):
        for hi in range(lo, nd + 1):
            if lo == 1 and hi == nd:
                continue  # that's the default case
            txt = plain(render_helptext_FIXED(
                num_correct=min(hi, nd), num_display_answers=nd, detailed_help_text=False,
                has_min_select_attrib=(lo > 1), has_max_select_attrib=(hi < nd),
                min_options_to_select=lo, max_options_to_select=hi))
            if "You must select at least one option" in txt and ("between" in txt or "at least" in txt or "at most" in txt or "exactly" in txt):
                constrained_leak.append((nd, (lo, hi), txt))
print(f"new sentence leaked into a constrained branch? {len(constrained_leak)} (must be 0)")
for r in constrained_leak[:10]:
    print("  LEAK:", r)
