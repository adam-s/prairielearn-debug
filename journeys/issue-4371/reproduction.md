# issue-4371: pl-string-input and pl-symbolic-input eat spaces from labels when using math

Source: https://github.com/PrairieLearn/PrairieLearn/issues/4371

## Problem
When a `pl-string-input` / `pl-symbolic-input` label contains MathJax (`$...$`) followed by
a trailing space and more text (e.g. `label="$L$ is "`), the space between the rendered math
and the following word is collapsed, so the user sees `Lis` instead of `L is`.

## Reproduce
1. Author a question with `<pl-string-input answers-name="x" label="$L$ is " />`
   (and the symbolic-input twin).
2. Render the question page in a browser; MathJax typesets the `$L$`.
3. Observe the rendered label: the space after the typeset math is gone -> `Lis`.

## Expected vs Actual
- Expected: `L is` — the literal trailing space after `$L$` is preserved between the math and `is`.
- Actual: `Lis` — the trailing whitespace of the math sub-span is dropped.

## Root-cause hypothesis
Frontend / CSS rendering. The label is emitted into
`<span class="input-group-text" ...>{{{label}}}</span>`. Bootstrap 5.3's `.input-group-text`
sets `display: flex; align-items: center;`. Per CSS flex layout each direct child becomes a
flex item, and white space at the edges of flex items is trimmed (flex items behave like the
end of a line for white-space collapsing). MathJax wraps `$L$` in its own inline element, so
the space between that math element and the following text run is collapsed by the flex box.

Maintainer @nwalters512 confirmed the same diagnosis in the issue thread:
> This is a byproduct of the fact that `.input-group-text` has `display: flex` set ...
> flex items are treated as being at the end of a line, and thus trailing spaces are trimmed.
> Overriding that to use `display: inline-block`/`block` fixes this, as does `white-space: pre`.

Ring-0 suspect file(s):
- `apps/prairielearn/elements/pl-string-input/pl-string-input.css` (+ `.mustache` label span)
- `apps/prairielearn/elements/pl-symbolic-input/pl-symbolic-input.css` (+ `.mustache` label span)

The label markup is `<span class="input-group-text">{{{label}}}</span>` in both mustache files;
the fix is a CSS rule scoped to the label span that stops flex whitespace-trimming
without breaking centering/wrapping.

## Issue body
```
Inside a pl-string-input or a pl-symbolic-input, consider these labels:
  * `label="$L$ is "`
  * `label="$y\;$ is"`
  * `label="$y$&nbsp;is"`

In the first one, something eats the space between L and `is` so I visually get `Lis`.
The second two are possible workaround.
```
