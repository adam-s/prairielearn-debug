# `pl-checkbox` shows every correct option when `max-correct` is set without `number-answers`

## Summary

I have a `pl-checkbox` question that has more correct options than I want a
student to see at once. I set `max-correct` to cap how many correct options
appear in a variant, and I intentionally **don't** set `number-answers` — I want
PrairieLearn to size the displayed set of answers automatically.

But `max-correct` seems to be ignored: **every** correct option is displayed.
Because all the correct options show up, a student who is supposed to select the
correct ones is forced to pick more correct answers than `max-correct` was meant
to allow, and on those variants there's no way to get full credit.

## Steps to reproduce

A question with 5 correct options and 4 incorrect options, capping correct
options at 4:

```html
<pl-checkbox answers-name="ans" min-correct="2" max-correct="4">
  <pl-answer correct="true">Correct 1</pl-answer>
  <pl-answer correct="true">Correct 2</pl-answer>
  <pl-answer correct="true">Correct 3</pl-answer>
  <pl-answer correct="true">Correct 4</pl-answer>
  <pl-answer correct="true">Correct 5</pl-answer>
  <pl-answer>Incorrect 1</pl-answer>
  <pl-answer>Incorrect 2</pl-answer>
  <pl-answer>Incorrect 3</pl-answer>
  <pl-answer>Incorrect 4</pl-answer>
</pl-checkbox>
```

Generate the question a few times and look at how many **correct** options are
shown.

## Expected

With `max-correct="4"`, at most 4 correct options should be displayed in any
variant — the element should size the total displayed answers so the cap holds,
even though `number-answers` isn't specified.

## Actual

All 5 correct options are displayed. `max-correct` only appears to take effect
if I also set `number-answers` explicitly; on its own it's ignored.

## Notes

Setting `number-answers` by hand is a workaround, but `max-correct` alone should
be honored.
