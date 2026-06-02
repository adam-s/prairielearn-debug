# pl-drawing objects with numeric labels are not handled correctly

## Problem

In a `pl-drawing` element, an object whose **label is a number** — e.g. a point, line, or text
annotation labeled `5` rather than a word — is not handled the same way as one with an ordinary
text label. Something about a purely numeric label is treated differently from a textual one.

## Expected

A numeric label like `5` should be treated exactly like any other text label — it should render as
the text "5" on the drawing, the same way a label like `A` renders as "A".

## Actual

An object given a numeric label does not behave like the equivalent object given a text label — its
label is mishandled.
