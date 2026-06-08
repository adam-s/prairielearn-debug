# issue-5919: Allow a zone with no questions

Source: https://github.com/PrairieLearn/PrairieLearn/issues/5919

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
When planning an assessment, I usually start by sketching out sections to identify what types of questions I want to include. Then, I fill in questions in each section (sometimes having to create questions, sometimes using existing questions).

In PL, this does not work well because it does not allow an assessment to have a zone with no questions. If you define an assessment with just a title, it raises a sync error with:

```
REQUIRED should have required property 'questions'

   7 |   "allowAccess": [],
   8 |   "zones": [
>  9 |     {
     |     ^ ☹️  questions is missing here!
  10 |       "title": "A section I want to include"
  11 |     },
  12 |     {
```

If you include an empty `questions` list, it's also a sync error with:

```
MINITEMS should NOT have fewer than 1 items

   9 |     {
  10 |       "title": "A section I want to include",
> 11 |       "questions": []
     |                    ^^ 👈🏽  minItems should NOT have fewer than 1 items
  12 |     },
  13 |     {
  14 |       "title": "Notebook uploads",
```

The workaround is to use a placeholder question in each section... but this is awkward, and makes it more difficult to keep track of what's in the assessment. Especially if you are collaborating with someone else to write the assessment. (Everyone has to remember what's a placeholder and what's real.) And you need a unique placeholder question for every section.

I would appreciate the ability to create a zone with an empty questions list.
```
