#!/usr/bin/env python3
"""Slice probe (Python) — isolate ONE function and exercise it with full I/O
observability. The fastest empirical layer for a localized Python bug.

Setup:
  1. ./scripts/inject-trace.sh --worktree <wt>   # installs pldebug_trace.py
  2. Put this probe where it can import the spine + the slice (next to the slice,
     or set PYTHONPATH). Edit the IMPORT and CASES blocks below.
  3. Run:  PL_TRACE=1 python3 slice-probe.py
  Reads PL_TRACE/PL_TRACE_FILE env; always mirrors trace lines to stderr.

To see WHERE a value goes wrong (not just that it did), also add ring-0
`trace(...)`/`span(...)` calls INSIDE the slice's own source at each transform.
If the slice's module pulls heavy deps you can't load, import only the function
or copy its body here and stub the deps — exercise the logic, not the module.
"""
import os
import sys

os.environ.setdefault("PL_TRACE", "1")
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pldebug_trace import span, trace  # noqa: E402  (installed by inject-trace.sh)

# --- 1. import the slice (EDIT) --------------------------------------------
from prairielearn.internal.example import target_function as SLICE  # EDIT

# --- 2. cases: args -> expected (EDIT; add the BUG case first — it must fail) -
CASES = [
    {"name": "happy-path", "args": ("input",), "expect": "output"},
    # {"name": "bug-repro", "args": (...,), "expect": ...},
]

# --- 3. exercise with input / output tracing -------------------------------
fails = 0
for c in CASES:
    trace("slice", "input", {"case": c["name"], "args": c["args"]}, ring=0, corr=c["name"])
    with span("slice", "call", {"case": c["name"]}, ring=0, corr=c["name"]):
        got = SLICE(*c["args"])
    ok = got == c["expect"]
    fails += 0 if ok else 1
    trace(
        "slice", "output",
        {"case": c["name"], "got": got, "expect": c["expect"], "ok": ok},
        ring=0, corr=c["name"],
    )

print(f"\n{len(CASES) - fails}/{len(CASES)} cases match expected", file=sys.stderr)
sys.exit(1 if fails else 0)
