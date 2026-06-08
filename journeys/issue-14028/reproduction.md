# issue-14028: Clean up remnants of v1 AI question generation

Source: https://github.com/PrairieLearn/PrairieLearn/issues/14028

## Problem
_(1–2 sentences — what's broken)_

## Reproduce
1. …

## Expected vs Actual
- Expected: …
- Actual: …

## Root-cause hypothesis
_(frontend / API / SQL / TS⇄Python boundary / race / migration)_
Ring-0 suspect file(s) for trace injection: …

## Issue body
```
We should remove unused database tables (including but potentially not limited to `question_generation_context_embeddings` and `ai_question_generation_prompts`), enums (`enum_ai_question_generation_prompt_type`), and any remaining code.

We should consider if we can remove the `pgvector` extension retroactively to simplify the databases we need to create locally and in testing.

Before dropping tables, consider if there's any value in trying to preserve historical data.
```
