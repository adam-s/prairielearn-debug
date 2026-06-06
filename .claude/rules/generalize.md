---
description: MANDATORY — every harness/.claude instruction change must generalize. Nothing specific.
---

# The Generalization Law (MANDATORY)

This is the single most important rule of the tuning loop. It governs every edit made to the harness and `.claude` while improving them.

> **Every instruction change MUST generalize. A good fix works for *any* future issue, not just the one that exposed the gap. If you can name a specific issue, file, symptom, library, function, or error in the fix, it is overfit — rewrite it as a principle, or drop it.**

The eval uses one issue at a time as a *probe*. The probe reveals a gap. The fix must close that gap **for all issues**, not memorize the probe. Memorized specifics accumulate into noise and collapse the loop; principles compound.

## Reflect at the end of every journey (the self-improvement reflex)

This is **not only for the `tune` eval** — *every* journey ends with it, real issues included. Once the work is done (and torn down), ask yourself:

> *Knowing what I now know, what single change to the **instructions** — not this specific fix — would most help a blind agent on a future, unrelated issue?*

Hold each candidate to three tests, then apply what survives — as a **separate harness change, never mixed into the fix** — or conclude nothing qualifies and change nothing:

1. **Generalizes** — names no specific issue / file / symbol / library (the law above). Overfit → rewrite as a principle, or drop.
2. **Adds no contradiction** — reconcile or drop it so the count of conflicting instructions stays **zero**. A new rule that fights an existing one is a regression, not an improvement.
3. **Leaves the set leaner** — prefer **deleting or tightening** an existing instruction over adding a new one; fold, don't append. The instruction set should trend shorter and clearer, never bloat.

**Silence is a valid — and common — result:** most journeys should change nothing. The reflex itself is the product: an instruction set that compounds instead of accreting.

## The test (apply to every proposed edit)

Ask: *"Does this name something that only matters for the current probe?"*
- Mentions a specific issue/PR number, a specific file path, a specific function/symbol, a specific library, or the specific symptom → **OVERFIT. Rewrite or drop.**
- States a principle, a method, or a class of problem that a fresh agent could apply to an issue you've never seen → **GENERAL. Keep.**

Tag every diagnosed fix `GENERALIZED=yes` or `GENERALIZED=no`. **Only `yes` is applied.** `no` findings are dropped (or rewritten until they become `yes`).

## BAD → GOOD (rewrite the specific into the principle)

(The BAD lines below are deliberately anchored to a specific spot — that is what makes them overfit. The referents are hypothetical; never anchor a rule to a real case.)

- BAD: "In the text-render helper, the second decode call double-processes — remove that call."
  GOOD: "When output is mangled by a transform applied twice, find the single transform site and prove the duplication with a minimal repro before editing."
- BAD: "For that widget's scroll bug, add `preventDefault` on wheel events."
  GOOD: "When an input changes value without a deliberate user edit, suspect an ambient browser event (wheel/scroll/autofill) bound to that control."
- BAD: "Check the order-processing module around line 200 for the race."
  GOOD: "For 'sometimes wrong' state bugs, trace the read→write ordering of the suspect record across concurrent requests."

## Why this is a hard gate

A harness tuned with specifics scores well on its probes and fails on everything else — the definition of overfitting. The product is an instruction set that drives a *blind* agent to the right answer on issues it has never seen. Generality is the only thing that transfers.
