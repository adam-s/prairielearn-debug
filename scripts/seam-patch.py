#!/usr/bin/env python3
"""seam-patch.py — wire the @pldebug/trace spine ACROSS the TS<->Python code-caller
boundary, so one correlation id (the request id) flows Node -> code-caller -> Python
and the merged trace sorts into a single timeline. The seam the harness exists for.

Three insertions, all after stable anchors, all marker-wrapped (idempotent + reversible):
  1. code-caller-native.ts: import the spine.
  2. code-caller-native.ts: stamp the corr id into the call payload + trace the TS side.
  3. zygote.py:             read the corr id back + trace the Python side.
  4. server.ts:             bind a per-request corr id so the whole request shares one id.

Usage: seam-patch.py {apply|revert} <worktree>
"""
import os
import re
import sys
from collections import OrderedDict

MODE, WT = sys.argv[1], sys.argv[2]
APP = os.path.join(WT, "apps/prairielearn")

PATCHES = [
    (
        "src/lib/code-caller/code-caller-native.ts",
        "import { type ChildProcess } from 'child_process';",
        "import { trace, withCorrelation, getCorrelationId, newCorrelationId } "
        "from '../pldebug-trace.js'; // PLDEBUG-SEAM-IMPORT\n",
    ),
    (
        "src/lib/code-caller/code-caller-native.ts",
        "const callData = {",
        "    // PLDEBUG-SEAM: one corr id for both sides (request id if inside a request,\n"
        "    // else a fresh per-call id); stamp it into the Python payload below.\n"
        "    const __plcorr = getCorrelationId() ?? newCorrelationId('call');\n"
        "    (callData as any).corr = __plcorr;\n"
        "    withCorrelation(__plcorr, () =>\n"
        "      trace('code-caller-native:call', `sent ${fcn}`, () => ({ file, fcn }), 1),\n"
        "    );\n"
        "    // PLDEBUG-SEAM-END\n",
    ),
    (
        "python/zygote.py",
        'forbidden_modules = inp.get("forbidden_modules", None)',
        "            # PLDEBUG-SEAM: trace the Python side with the corr the code-caller stamped.\n"
        "            try:\n"
        "                from pldebug_trace import trace as _pltrace\n"
        "\n"
        '                _pltrace("zygote:call", "recv " + str(inp.get("fcn")),\n'
        '                         {"file": inp.get("file")}, ring=1, corr=inp.get("corr", "-"))\n'
        "            except Exception:\n"
        "                pass\n"
        "            # PLDEBUG-SEAM-END\n",
    ),
    (
        "src/server.ts",
        "const app = express();",
        "  // PLDEBUG-SEAM: bind a per-request corr id so one request's id flows\n"
        "  // Node -> code-caller -> Python and the merged trace is one timeline.\n"
        "  if (process.env.PL_TRACE === '1') {\n"
        "    const { withCorrelation: _wc, newCorrelationId: _nc, trace: _pt } = await import(\n"
        "      './lib/pldebug-trace.js'\n"
        "    );\n"
        "    app.use((req, res, next) =>\n"
        "      _wc(_nc('req'), () => {\n"
        "        _pt('http:request', `${req.method} ${req.path}`, undefined, 1);\n"
        "        next();\n"
        "      }),\n"
        "    );\n"
        "  }\n"
        "  // PLDEBUG-SEAM-END\n",
    ),
]


def insert_after_line(text: str, anchor: str, block: str):
    out, done = [], False
    for ln in text.splitlines(keepends=True):
        out.append(ln)
        if not done and anchor in ln:
            out.append(block)
            done = True
    return "".join(out), done


def main() -> int:
    byfile: "OrderedDict[str, list]" = OrderedDict()
    for rel, anchor, block in PATCHES:
        byfile.setdefault(rel, []).append((anchor, block))

    if MODE == "apply":
        for rel, patches in byfile.items():
            p = os.path.join(APP, rel)
            if not os.path.exists(p):
                print(f"  WARN seam: {rel} missing — skipping")
                continue
            s = open(p, encoding="utf-8").read()
            if "PLDEBUG-SEAM" in s:
                print(f"  seam: {rel} already wired (skip)")
                continue
            ok = True
            for anchor, block in patches:
                s, done = insert_after_line(s, anchor, block)
                if not done:
                    print(f"  WARN seam: anchor not found in {rel} — wire manually "
                          "(reference/control-surfaces.md). PL may have changed.")
                    ok = False
                    break
            if ok:
                open(p, "w", encoding="utf-8").write(s)
                print(f"  seam: wired {rel}")
    elif MODE == "revert":
        for rel in (
            "src/lib/code-caller/code-caller-native.ts",
            "python/zygote.py",
            "src/server.ts",
        ):
            p = os.path.join(APP, rel)
            if not os.path.exists(p):
                continue
            # Line-based strip (no regex over-match): drop any IMPORT line, and every
            # line from a block-start marker through its PLDEBUG-SEAM-END, inclusive.
            out, in_block = [], False
            for ln in open(p, encoding="utf-8").read().splitlines(keepends=True):
                if "PLDEBUG-SEAM-IMPORT" in ln:
                    continue
                if not in_block and "PLDEBUG-SEAM" in ln and "PLDEBUG-SEAM-END" not in ln:
                    in_block = True
                    continue
                if in_block:
                    if "PLDEBUG-SEAM-END" in ln:
                        in_block = False
                    continue
                out.append(ln)
            open(p, "w", encoding="utf-8").write("".join(out))
        print("  seam: reverted")
    else:
        print(f"unknown mode: {MODE}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
