# Allow an assessment zone with no questions

> Tracking a fix for upstream issue **PrairieLearn/PrairieLearn#5919** — https://github.com/PrairieLearn/PrairieLearn/issues/5919
> (This issue and its PR live on a fork and are not filed against the upstream repository.)

## Problem

When planning an assessment, it's natural to sketch out the sections (zones) first and fill in the questions later. PrairieLearn currently forbids this: a zone with no questions is rejected at sync time.

- A zone with only a title (no `questions` key) fails sync with:
  ```
  REQUIRED should have required property 'questions'
  ```
- A zone with an explicit empty list `"questions": []` fails sync with:
  ```
  MINITEMS should NOT have fewer than 1 items
  ```

The only workaround is a placeholder question per section, which is awkward and error-prone when collaborating (everyone has to remember which questions are placeholders).

## Request

Allow a zone to have an empty (or omitted) `questions` list so an assessment can be drafted section-by-section.

## Why this is reasonable / low-risk

- The assessment **schema is generated from a single Zod source** (`apps/prairielearn/src/schemas/infoAssessment.ts`). The sibling `zones` array is already declared optional-with-default; applying the same idiom to `questions` clears both error cases at once.
- The sync DB sproc (`sync_assessments.sql`) already inserts the zone row independently of its questions and iterates the per-zone question pool with `jsonb_array_elements`, which is a no-op for an empty list. An empty zone becomes a valid `zones` row with no child rows.
- Recent maintainer work already treats zero-question / zero-zone shapes as legal (e.g. the assessment-editor deletion logic notes "an assessment with no zones is valid", and the sync-time configuration warnings already compute an effective zone size that tolerates 0).

## Acceptance criteria

- An assessment containing a zone with `"questions": []`, and one that omits `questions` entirely, both **sync without error**.
- Existing assessments and the assessment editor continue to behave unchanged.

A proposed fix (schema relaxation + regenerated JSON schema + sync regression tests + doc update) is in the linked pull request.
