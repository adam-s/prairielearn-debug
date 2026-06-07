"""
Exhaustive slice: for every small (min_opt, max_opt, num_display) the element can
produce, compare what the help text CLAIMS to what parse() ENFORCES.

A help text is ACCURATE iff a student reading only that text would never (a) submit
a count parse() rejects believing it's fine, nor (b) be told a count is forbidden
that is actually allowed. We model the "claimed allowed interval" from the text.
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


def render_helptext(*, num_correct, num_display_answers, detailed_help_text,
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
    return f"Select all possible options that apply.{number_correct_text}"


def plain(s):
    return re.sub(r"</?b>", "", s)


def claimed_interval(text, num_display):
    """Parse the [lo,hi] a student would infer from the visible help text."""
    t = plain(text)
    m = re.search(r"between (\d+) and (\d+) options", t)
    if m:
        return int(m.group(1)), int(m.group(2))
    m = re.search(r"exactly (\d+) options", t)
    if m:
        return int(m.group(1)), int(m.group(1))
    m = re.search(r"at least (\d+) options?", t)
    if m:
        return int(m.group(1)), num_display  # no stated upper -> all
    m = re.search(r"at most (\d+) options", t)
    if m:
        return 1, int(m.group(1))  # "select... at most N" : PL still requires >=1
    if "all possible options that apply" in t:
        # "select all that apply": a student infers "pick every correct one; 0..all".
        # Crucially this gives NO hint of a minimum. We model the inferred interval
        # as 0..num_display (selecting none, if you believe none apply, seems fine).
        return 0, num_display
    return None


# Exhaustive over the element's own constraints:
#   1 <= min_opt <= max_opt <= num_display ; min_opt >= MIN_SELECT_DEFAULT(=1)
rows = []
for nd in range(2, 6):
    for lo in range(1, nd + 1):
        for hi in range(lo, nd + 1):
            # Reproduce how the EFFECTIVE attribs arise. We test the two attribute
            # provenances that yield this (lo,hi): explicit min-select/max-select.
            has_min = lo != 1 or True  # we set min-select explicitly iff lo>1 normally,
            # but to study the comparison bug we also try has_max when hi<nd OR hi==nd.
            for (hmin, hmax, det, prov) in [
                (lo > 1, hi < nd, False, "explicit min/max-select"),
                # detailed-help-text path (min-correct/max-correct), no explicit selects:
                (False, False, True, "detailed-help-text (min/max-correct)"),
            ]:
                txt = plain(render_helptext(
                    num_correct=min(hi, nd), num_display_answers=nd, detailed_help_text=det,
                    has_min_select_attrib=hmin, has_max_select_attrib=hmax,
                    min_options_to_select=lo, max_options_to_select=hi))
                ci = claimed_interval(txt, nd)
                enforced = (lo, hi)
                bad = []
                if ci is None:
                    bad.append("unparseable")
                else:
                    clo, chi = ci
                    # under-restrictive: text allows a count parse() rejects
                    if clo < lo:
                        bad.append(f"text allows >={clo} but parse needs >={lo} (min hidden)")
                    if chi > hi:
                        bad.append(f"text allows <={chi} but parse needs <={hi} (max hidden)")
                    # over-restrictive: text forbids a count parse() allows
                    if clo > lo:
                        bad.append(f"text demands >={clo} but parse allows >={lo}")
                    if chi < hi:
                        bad.append(f"text demands <={chi} but parse allows <={hi}")
                if bad:
                    rows.append((nd, enforced, prov, txt, "; ".join(bad)))

print(f"{'nd':<3}{'enforced':<12}{'provenance':<38}{'TEXT':<48}ISSUE")
print("-" * 140)
seen = set()
for (nd, enf, prov, txt, issue) in rows:
    key = (enf, prov, txt, nd)
    if key in seen:
        continue
    seen.add(key)
    print(f"{nd:<3}{str(enf):<12}{prov:<38}{txt!r:<48}{issue}")
print("-" * 140)
print(f"total flagged config-instances: {len(rows)} (deduped above)")
