# Question traverse corrupts escaped HTML entities

## Details

When element code produces output that contains an **escaped** HTML entity such as
`&amp;gt;` (which is meant to display literally to the student as `&gt;`), the
rendered question instead shows `>`. The intended escaping is lost somewhere in the
question render / traverse pipeline.

Concretely, a string like `&amp;lt;div&amp;gt;` coming out of an element ends up in
the page as `&lt;div&gt;` (which the browser then shows as `<div>`), instead of
surviving as the literal `&amp;lt;div&amp;gt;` (which should display as `&lt;div&gt;`).

## Reproduce

1. Have an element return a string containing an escaped entity, e.g.
   `<div>&amp;lt;div&amp;gt;</div>`.
2. Render the question containing that element.
3. Observe the rendered HTML is `<div>&lt;div&gt;</div>` (displays as `<div>`),
   rather than the expected `<div>&amp;lt;div&amp;gt;</div>` (displays as `&lt;div&gt;`).

## Expected

Escaped entities produced by element code should pass through the traverse/render
step unchanged — `&amp;gt;` stays `&amp;gt;`.

## Actual

The escaping is collapsed one level: `&amp;gt;` becomes `&gt;`.
